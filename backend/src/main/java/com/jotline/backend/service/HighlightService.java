package com.jotline.backend.service;

import org.springframework.data.domain.Sort;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import com.jotline.backend.dto.CreateHighlightRequest;
import com.jotline.backend.dto.HighlightResponse;
import com.jotline.backend.dto.PageSummaryResponse;
import com.jotline.backend.dto.UpdateHighlightRequest;
import com.jotline.backend.model.Highlight;
import com.jotline.backend.model.Page;
import com.jotline.backend.model.Tag;
import com.jotline.backend.model.User;
import com.jotline.backend.repository.HighlightRepository;
import com.jotline.backend.repository.PageRepository;
import com.jotline.backend.repository.TagRepository;
import com.jotline.backend.repository.UserRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.*;

@Service
public class HighlightService {



    private final UserRepository userRepository;
    private final PageRepository pageRepository;
    private final HighlightRepository highlightRepository;
    private final TagRepository tagRepository;

    public HighlightService(
            UserRepository userRepository,
            PageRepository pageRepository,
            HighlightRepository highlightRepository,
            TagRepository tagRepository
    ) {
        this.userRepository = userRepository;
        this.pageRepository = pageRepository;
        this.highlightRepository = highlightRepository;
        this.tagRepository = tagRepository;
    }

    private User getCurrentUser() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !auth.isAuthenticated() || auth.getName() == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Not authenticated");
        }
        return userRepository.findByEmail(auth.getName())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "User not found"));
    }

    @Transactional
    public HighlightResponse createHighlight(CreateHighlightRequest req) {
        User user = getCurrentUser();

        String highlightId = (req.id() != null && !req.id().isBlank())
                ? req.id().trim()
                : UUID.randomUUID().toString();

        Optional<Highlight> existingOpt = highlightRepository.findById(highlightId);
        Highlight highlight;
        if (existingOpt.isPresent()) {
            Highlight existing = existingOpt.get();
            if (!existing.getPage().getUser().getId().equals(user.getId())) {
                throw new ResponseStatusException(HttpStatus.CONFLICT, "Highlight ID already exists");
            }
            highlight = existing;
        } else {
            highlight = new Highlight();
            highlight.setId(highlightId);
        }

        Page page = pageRepository.findByUserIdAndPageKey(user.getId(), req.pageKey())
                .orElseGet(() -> {
                    Page p = new Page();
                    p.setUser(user);
                    p.setPageKey(req.pageKey());
                    return p;
                });

        page.setUrl(req.url());
        if (req.title() != null && !req.title().isBlank()) {
            page.setTitle(req.title());
        } else if (page.getTitle() == null) {
            page.setTitle(req.pageKey());
        }
        if (req.faviconUrl() != null && !req.faviconUrl().isBlank()) {
            page.setFaviconUrl(req.faviconUrl());
        }
        page.setUpdatedAt(Instant.now());
        page = pageRepository.save(page);

        highlight.setPage(page);
        highlight.setText(req.text());
        highlight.setPrefix(truncate(req.prefix(), 64));
        highlight.setSuffix(truncate(req.suffix(), 64));
        highlight.setColor(isValidHex(req.color()) ? req.color().toLowerCase() : "#fdd835");
        highlight.setStyle("underline".equalsIgnoreCase(req.style()) ? "underline" : "highlight");
        highlight.setNote(req.note() != null ? req.note() : "");

        if (req.tags() != null && !req.tags().isEmpty()) {
            highlight.setTags(resolveTags(user, req.tags()));
        }

        Highlight saved = highlightRepository.save(highlight);
        return toHighlightResponse(saved);
    }
    @Transactional(readOnly = true)
    public List<HighlightResponse> getHighlights(
            String pageKey,
            String query,
            String style,
            String color,
            String tag
    ) {
        User user = getCurrentUser();

        String normalizedPageKey = (pageKey != null && !pageKey.isBlank()) ? pageKey.trim() : null;
        String normalizedStyle = (style != null && !style.isBlank()) ? style.trim().toLowerCase() : null;
        String normalizedColor = (color != null && !color.isBlank()) ? color.trim().toLowerCase() : null;
        String cleanedTag = normalizeTag(tag);
        String normalizedTag = cleanedTag.isBlank() ? null : cleanedTag;
        String normalizedQuery = (query != null && !query.isBlank()) ? query.trim().toLowerCase() : null;

        Sort sort = (normalizedPageKey != null)
                ? Sort.by(Sort.Direction.ASC, "createdAt")
                : Sort.by(Sort.Direction.DESC, "createdAt");

        return highlightRepository.searchHighlights(
                        user.getId(),
                        normalizedPageKey,
                        normalizedStyle,
                        normalizedColor,
                        normalizedTag,
                        normalizedQuery,
                        sort
                ).stream()
                .map(this::toHighlightResponse)
                .toList();
    }

    @Transactional
    public HighlightResponse updateHighlight(String id, UpdateHighlightRequest req) {
        User user = getCurrentUser();
        Highlight highlight = highlightRepository.findByIdAndPageUserId(id, user.getId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Highlight not found"));

        if (req.color() != null && isValidHex(req.color())) {
            highlight.setColor(req.color().toLowerCase());
        }
        if (req.style() != null && !req.style().isBlank()) {
            highlight.setStyle("underline".equalsIgnoreCase(req.style()) ? "underline" : "highlight");
        }
        if (req.note() != null) {
            highlight.setNote(req.note());
        }
        if (req.tags() != null) {
            highlight.setTags(resolveTags(user, req.tags()));
        }

        Page page = highlight.getPage();
        page.setUpdatedAt(Instant.now());
        pageRepository.save(page);

        Highlight saved = highlightRepository.save(highlight);
        return toHighlightResponse(saved);
    }

    @Transactional
    public void deleteHighlight(String id) {
        User user = getCurrentUser();
        Highlight highlight = highlightRepository.findByIdAndPageUserId(id, user.getId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Highlight not found"));

        Page page = highlight.getPage();
        highlight.getTags().clear();
        highlightRepository.delete(highlight);
        highlightRepository.flush();

        // Remove the page automatically if no highlights remain on it
        if (highlightRepository.countByPageId(page.getId()) == 0) {
            pageRepository.delete(page);
        }
    }

    @Transactional(readOnly = true)
    public List<PageSummaryResponse> getPages(String query, String tag) {
        User user = getCurrentUser();
        List<Highlight> allHighlights = highlightRepository.findAllByUserIdWithPageAndTags(user.getId());

        // Group highlights by page ID while preserving updatedAt DESC and createdAt ASC order
        Map<Long, List<Highlight>> highlightsByPage = new LinkedHashMap<>();
        for (Highlight h : allHighlights) {
            highlightsByPage.computeIfAbsent(h.getPage().getId(), k -> new ArrayList<>()).add(h);
        }

        String q = query != null ? query.trim().toLowerCase() : "";
        String normalizedTag = tag != null ? normalizeTag(tag) : "";

        List<PageSummaryResponse> results = new ArrayList<>();

        for (List<Highlight> items : highlightsByPage.values()) {
            Page page = items.get(0).getPage();

            List<String> pageTags = items.stream()
                    .flatMap(h -> h.getTags().stream().map(Tag::getName))
                    .distinct()
                    .sorted()
                    .toList();

            if (!normalizedTag.isBlank() && !pageTags.contains(normalizedTag)) {
                continue;
            }

            boolean pageMetaMatches = q.isBlank() || (
                    (page.getTitle() != null ? page.getTitle() : "") + " " +
                            page.getUrl() + " " +
                            String.join(" ", pageTags)
            ).toLowerCase().contains(q);

            List<Highlight> matchingItems = q.isBlank()
                    ? items
                    : items.stream().filter(h -> (
                    (h.getText() != null ? h.getText() : "") + " " +
                            (h.getNote() != null ? h.getNote() : "") + " " +
                            h.getTags().stream().map(Tag::getName).reduce("", (a, b) -> a + " " + b)
            ).toLowerCase().contains(q)).toList();

            if (!pageMetaMatches && matchingItems.isEmpty()) {
                continue;
            }

            List<PageSummaryResponse.Preview> previews = (matchingItems.isEmpty() ? items : matchingItems)
                    .stream()
                    .limit(2)
                    .map(h -> new PageSummaryResponse.Preview(h.getText(), h.getColor()))
                    .toList();

            results.add(new PageSummaryResponse(
                    page.getId(),
                    page.getPageKey(),
                    page.getUrl(),
                    page.getTitle(),
                    page.getFaviconUrl(),
                    page.getUpdatedAt(),
                    items.size(),
                    pageTags,
                    previews
            ));
        }

        return results;
    }
    @Transactional
    public void deletePage(Long pageId) {
        User user = getCurrentUser();
        Page page = pageRepository.findByIdAndUserId(pageId, user.getId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Page not found"));

        List<Highlight> items = highlightRepository.findByPageIdOrderByCreatedAtAsc(page.getId());
        items.forEach(h -> h.getTags().clear());
        highlightRepository.deleteAll(items);
        highlightRepository.flush();
        pageRepository.delete(page);
    }

    // --- Helpers ---

    private Set<Tag> resolveTags(User user, List<String> rawTags) {
        Set<String> cleanNames = new LinkedHashSet<>();
        for (String raw : rawTags) {
            String normalized = normalizeTag(raw);
            if (!normalized.isBlank()) {
                cleanNames.add(truncate(normalized, 64));
            }
        }

        Set<Tag> tags = new HashSet<>();
        for (String name : cleanNames) {
            Tag tag = tagRepository.findByUserIdAndName(user.getId(), name)
                    .orElseGet(() -> tagRepository.save(new Tag(user, name)));
            tags.add(tag);
        }
        return tags;
    }

    private HighlightResponse toHighlightResponse(Highlight h) {
        List<String> tagNames = h.getTags().stream()
                .map(Tag::getName)
                .sorted()
                .toList();

        return new HighlightResponse(
                h.getId(),
                h.getPage().getId(),
                h.getPage().getPageKey(),
                h.getPage().getUrl(),
                h.getPage().getTitle(),
                h.getText(),
                h.getPrefix(),
                h.getSuffix(),
                h.getColor(),
                h.getStyle(),
                h.getNote(),
                tagNames,
                h.getCreatedAt()
        );
    }

    private String normalizeTag(String raw) {
        if (raw == null) return "";
        return raw.trim()
                .replaceAll("^#+", "")
                .toLowerCase()
                .replaceAll("\\s+", "-")
                .replaceAll("[^a-z0-9_-]", "");
    }

    private boolean isValidHex(String hex) {
        return hex != null && hex.matches("^#[0-9a-fA-F]{6}$");
    }

    private String truncate(String value, int maxLen) {
        if (value == null) return null;
        return value.length() <= maxLen ? value : value.substring(0, maxLen);
    }
}