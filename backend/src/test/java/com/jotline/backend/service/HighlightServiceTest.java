package com.jotline.backend.service;

import com.jotline.backend.dto.CreateHighlightRequest;
import com.jotline.backend.dto.HighlightResponse;
import com.jotline.backend.dto.PageSummaryResponse;
import com.jotline.backend.model.Highlight;
import com.jotline.backend.model.Page;
import com.jotline.backend.model.Tag;
import com.jotline.backend.model.User;
import com.jotline.backend.repository.HighlightRepository;
import com.jotline.backend.repository.PageRepository;
import com.jotline.backend.repository.TagRepository;
import com.jotline.backend.repository.UserRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.HashSet;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class HighlightServiceTest {

    @Mock
    private UserRepository userRepository;
    @Mock
    private PageRepository pageRepository;
    @Mock
    private HighlightRepository highlightRepository;
    @Mock
    private TagRepository tagRepository;

    @InjectMocks
    private HighlightService highlightService;

    private User alice;
    private Page alicePage;

    @BeforeEach
    void setUp() {
        alice = new User();
        ReflectionTestUtils.setField(alice, "id", 1L);

        alicePage = new Page();
        ReflectionTestUtils.setField(alicePage, "id", 10L);
        alicePage.setUser(alice);
        alicePage.setPageKey("example.com/article");
        alicePage.setUrl("https://example.com/article");
        alicePage.setTitle("Example Article");
        alicePage.setUpdatedAt(Instant.now());

        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken("alice@example.com", null, List.of())
        );
        when(userRepository.findByEmail("alice@example.com")).thenReturn(Optional.of(alice));
    }

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void createHighlight_throwsConflict_whenIdBelongsToAnotherUser() {
        User bob = new User();
        ReflectionTestUtils.setField(bob, "id", 2L);

        Page bobPage = new Page();
        ReflectionTestUtils.setField(bobPage, "id", 20L);
        bobPage.setUser(bob);

        Highlight bobHighlight = new Highlight();
        bobHighlight.setId("hl-existing-id");
        bobHighlight.setPage(bobPage);

        when(highlightRepository.findById("hl-existing-id")).thenReturn(Optional.of(bobHighlight));

        CreateHighlightRequest req = buildCreateRequest(
                "hl-existing-id", "Attempted overwrite", "#fdd835", "highlight", List.of()
        );

        ResponseStatusException ex = assertThrows(
                ResponseStatusException.class,
                () -> highlightService.createHighlight(req)
        );

        assertEquals(HttpStatus.CONFLICT, ex.getStatusCode());
        verify(highlightRepository, never()).save(any());
        verify(pageRepository, never()).save(any());
    }

    @Test
    void createHighlight_updatesIdempotently_whenIdBelongsToSameUser() {
        Highlight existing = new Highlight();
        existing.setId("hl-alice-1");
        existing.setPage(alicePage);
        existing.setText("Old text");
        existing.setTags(new HashSet<>());

        when(highlightRepository.findById("hl-alice-1")).thenReturn(Optional.of(existing));
        when(pageRepository.findByUserIdAndPageKey(1L, "example.com/article")).thenReturn(Optional.of(alicePage));
        when(pageRepository.save(any(Page.class))).thenAnswer(inv -> inv.getArgument(0));
        when(highlightRepository.save(any(Highlight.class))).thenAnswer(inv -> inv.getArgument(0));

        CreateHighlightRequest req = buildCreateRequest(
                "hl-alice-1", "Updated text", "#4fc3f7", "underline", List.of()
        );

        HighlightResponse res = highlightService.createHighlight(req);

        assertEquals("hl-alice-1", res.id());
        assertEquals("Updated text", res.text());
        assertEquals("#4fc3f7", res.color());
        assertEquals("underline", res.style());
        verify(highlightRepository).save(existing);
    }

    @Test
    void createHighlight_generatesUuidAppliesDefaultsAndNormalizesTags() {
        when(highlightRepository.findById(anyString())).thenReturn(Optional.empty());
        when(pageRepository.findByUserIdAndPageKey(1L, "example.com/article")).thenReturn(Optional.of(alicePage));
        when(pageRepository.save(any(Page.class))).thenAnswer(inv -> inv.getArgument(0));
        when(tagRepository.findByUserIdAndName(eq(1L), anyString())).thenReturn(Optional.empty());
        when(tagRepository.save(any(Tag.class))).thenAnswer(inv -> inv.getArgument(0));
        when(highlightRepository.save(any(Highlight.class))).thenAnswer(inv -> inv.getArgument(0));

        CreateHighlightRequest req = buildCreateRequest(
                "   ", "Clean quote", "not-a-hex", "invalid-style", List.of(" #Java ", "Spring Boot!")
        );

        HighlightResponse res = highlightService.createHighlight(req);

        assertNotNull(res.id());
        assertFalse(res.id().isBlank());
        assertEquals("#fdd835", res.color());
        assertEquals("highlight", res.style());
        assertEquals(List.of("java", "spring-boot"), res.tags());
    }

    @Test
    void deleteHighlight_deletesPage_whenLastHighlightIsRemoved() {
        Highlight h = new Highlight();
        h.setId("hl-1");
        h.setPage(alicePage);
        h.setTags(new HashSet<>());

        when(highlightRepository.findByIdAndPageUserId("hl-1", 1L)).thenReturn(Optional.of(h));
        when(highlightRepository.countByPageId(10L)).thenReturn(0L);

        highlightService.deleteHighlight("hl-1");

        verify(highlightRepository).delete(h);
        verify(highlightRepository).flush();
        verify(pageRepository).delete(alicePage);
    }

    @Test
    void deleteHighlight_keepsPage_whenOtherHighlightsRemain() {
        Highlight h = new Highlight();
        h.setId("hl-1");
        h.setPage(alicePage);
        h.setTags(new HashSet<>());

        when(highlightRepository.findByIdAndPageUserId("hl-1", 1L)).thenReturn(Optional.of(h));
        when(highlightRepository.countByPageId(10L)).thenReturn(2L);

        highlightService.deleteHighlight("hl-1");

        verify(highlightRepository).delete(h);
        verify(pageRepository, never()).delete(any());
    }

    @Test
    void getPages_groupsHighlightsInSingleQuery_andLimitsPreviewsToTwo() {
        Highlight h1 = makeHighlight("h1", "First quote", "#fdd835", "java");
        Highlight h2 = makeHighlight("h2", "Second quote", "#81c784", "spring");
        Highlight h3 = makeHighlight("h3", "Third quote", "#4fc3f7", "java");

        when(highlightRepository.findAllByUserIdWithPageAndTags(1L)).thenReturn(List.of(h1, h2, h3));

        List<PageSummaryResponse> pages = highlightService.getPages(null, null);

        assertEquals(1, pages.size());
        assertEquals("example.com/article", pages.get(0).pageKey());
        assertEquals(2, pages.get(0).previews().size());
        assertEquals(List.of("java", "spring"), pages.get(0).tags());

        // Proves the N+1 per-page queries are completely gone
        verify(highlightRepository, times(1)).findAllByUserIdWithPageAndTags(1L);
        verify(highlightRepository, never()).findByPageIdOrderByCreatedAtAsc(any());
        verify(pageRepository, never()).findByUserIdOrderByUpdatedAtDesc(any());
    }

    // --- Helpers ---

    private Highlight makeHighlight(String id, String text, String color, String tagName) {
        Highlight h = new Highlight();
        h.setId(id);
        h.setPage(alicePage);
        h.setText(text);
        h.setColor(color);
        h.setStyle("highlight");
        h.setTags(new HashSet<>(List.of(new Tag(alice, tagName))));
        return h;
    }

    private CreateHighlightRequest buildCreateRequest(
            String id,
            String text,
            String color,
            String style,
            List<String> tags
    ) {
        return new CreateHighlightRequest(
                id,
                "example.com/article",
                "https://example.com/article",
                "Example Article",
                "https://example.com/favicon.ico",
                text,
                "prefix",
                "suffix",
                color,
                style,
                "sample note",
                tags
        );
    }
}