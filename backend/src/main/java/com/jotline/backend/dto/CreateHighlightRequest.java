package com.jotline.backend.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.util.List;

public record CreateHighlightRequest(
        @Size(max = 64, message = "id is too long") String id,
        @NotBlank(message = "pageKey is required") @Size(max = 512) String pageKey,
        @NotBlank(message = "url is required")
        @Size(max = 2048)
        @Pattern(regexp = "^https?://.+", message = "url must start with http:// or https://")
        String url,
        @Size(max = 512) String title,
        @Size(max = 2048) String faviconUrl,
        @NotBlank(message = "text is required") @Size(max = 10000) String text,
        @Size(max = 256) String prefix,
        @Size(max = 256) String suffix,
        @Size(max = 16) String color,
        @Size(max = 16) String style,
        @Size(max = 10000) String note,
        @Size(max = 20, message = "At most 20 tags allowed")
        List<@Size(max = 64) String> tags
) {}
