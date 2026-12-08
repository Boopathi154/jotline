package com.jotline.backend.dto;

import java.util.List;

public record UpdateHighlightRequest(
        String color,
        String style,
        String note,
        List<String> tags
) {}