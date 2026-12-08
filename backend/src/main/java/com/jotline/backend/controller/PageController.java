package com.jotline.backend.controller;

import com.jotline.backend.dto.PageSummaryResponse;
import com.jotline.backend.service.HighlightService;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/pages")
public class PageController {

    private final HighlightService highlightService;

    public PageController(HighlightService highlightService) {
        this.highlightService = highlightService;
    }

    @GetMapping
    public List<PageSummaryResponse> list(
            @RequestParam(required = false) String q,
            @RequestParam(required = false) String tag
    ) {
        return highlightService.getPages(q, tag);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@PathVariable Long id) {
        highlightService.deletePage(id);
    }
}