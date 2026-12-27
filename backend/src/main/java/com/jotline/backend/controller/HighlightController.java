package com.jotline.backend.controller;

import com.jotline.backend.dto.CreateHighlightRequest;
import com.jotline.backend.dto.HighlightResponse;
import com.jotline.backend.dto.UpdateHighlightRequest;
import com.jotline.backend.service.HighlightService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/highlights")
public class HighlightController {

    private final HighlightService highlightService;

    public HighlightController(HighlightService highlightService) {
        this.highlightService = highlightService;
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public HighlightResponse create(@Valid @RequestBody CreateHighlightRequest request) {
        return highlightService.createHighlight(request);
    }

    @GetMapping
    public List<HighlightResponse> list(
            @RequestParam(required = false) String pageKey,
            @RequestParam(required = false) String q,
            @RequestParam(required = false) String style,
            @RequestParam(required = false) String color,
            @RequestParam(required = false) String tag
    ) {
        return highlightService.getHighlights(pageKey, q, style, color, tag);
    }

    @PatchMapping("/{id}")
    public HighlightResponse update(
            @PathVariable String id,
            @Valid @RequestBody UpdateHighlightRequest request
    ) {
        return highlightService.updateHighlight(id, request);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@PathVariable String id) {
        highlightService.deleteHighlight(id);
    }
}