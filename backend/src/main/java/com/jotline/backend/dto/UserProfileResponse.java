package com.jotline.backend.dto;

public record UserProfileResponse(
        Long id,
        String email,
        String palette
) {}