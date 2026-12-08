package com.jotline.backend.dto;

import java.time.Instant;
import java.util.List;

public record HighlightResponse(
        String id,
        Long pageId,
        String pageKey,
        String url,
        String pageTitle,
        String text,
        String prefix,
        String suffix,
        String color,
        String style,
        String note,
        List<String> tags,
        Instant createdAt
) {}