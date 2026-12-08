package com.jotline.backend.dto;

public record AuthResponse(
        String token,
        Long userId,
        String email,
        String palette
) {}