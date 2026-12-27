package com.jotline.backend.dto;

import jakarta.validation.constraints.Size;
import java.util.List;

public record UpdateHighlightRequest(
        @Size(max = 16) String color,
        @Size(max = 16) String style,
        @Size(max = 20000) String note,
        @Size(max = 20, message = "At most 20 tags allowed")
        List<@Size(max = 64) String> tags
) {}
