package com.jotline.backend.dto;

import java.time.Instant;
import java.util.List;

public record PageSummaryResponse(
        Long id,
        String pageKey,
        String url,
        String title,
        String faviconUrl,
        Instant updatedAt,
        int highlightCount,
        List<String> tags,
        List<Preview> previews
) {
    public record Preview(String text, String color) {}
}