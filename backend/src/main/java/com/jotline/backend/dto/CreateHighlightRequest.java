package com.jotline.backend.dto;

import jakarta.validation.constraints.NotBlank;
import java.util.List;

public record CreateHighlightRequest(
        String id,
        @NotBlank(message = "pageKey is required") String pageKey,
        @NotBlank(message = "url is required") String url,
        String title,
        String faviconUrl,
        @NotBlank(message = "text is required") String text,
        String prefix,
        String suffix,
        String color,
        String style,
        String note,
        List<String> tags
) {}