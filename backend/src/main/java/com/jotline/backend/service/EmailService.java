package com.jotline.backend.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;

import java.util.List;
import java.util.Map;

@Service
public class EmailService {

    private static final Logger log = LoggerFactory.getLogger(EmailService.class);

    private final RestClient restClient;
    private final String apiKey;
    private final String senderEmail;
    private final String senderName;
    private final String replyToEmail;
    private final String replyToName;

    public EmailService(
            @Value("${jotline.brevo.api-key:}") String apiKey,
            @Value("${jotline.brevo.sender-email:boopuapps+jotline@gmail.com}") String senderEmail,
            @Value("${jotline.brevo.sender-name:JotLine}") String senderName,
            @Value("${jotline.brevo.reply-to-email:boopuapps+jotline-support@gmail.com}") String replyToEmail,
            @Value("${jotline.brevo.reply-to-name:JotLine Support}") String replyToName
    ) {
        this.restClient = RestClient.builder()
                .baseUrl("https://api.brevo.com")
                .build();
        this.apiKey = apiKey;
        this.senderEmail = senderEmail;
        this.senderName = senderName;
        this.replyToEmail = replyToEmail;
        this.replyToName = replyToName;
    }

    public void sendPasswordResetOtp(String recipientEmail, String otp) {
        if (apiKey == null || apiKey.isBlank()) {
            log.error("BREVO_API_KEY is not configured; cannot send password reset email.");
            throw new PasswordResetException("Email service is temporarily unavailable.");
        }

        String textBody = """
                Your JotLine password reset code is: %s

                This code expires in 15 minutes. If you did not request a password reset, you can safely ignore this email.
                """.formatted(otp);

        String htmlBody = """
                <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto; color: #222;">
                  <h2 style="margin-bottom: 8px;">Reset your JotLine password</h2>
                  <p style="margin-top: 0; color: #555;">Enter this 6-digit verification code in JotLine:</p>
                  <div style="font-size: 32px; font-weight: 700; letter-spacing: 6px; padding: 14px 18px; background: #f5f5f5; border-radius: 8px; display: inline-block; margin: 12px 0;">
                    %s
                  </div>
                  <p style="font-size: 13px; color: #666;">This code expires in 15 minutes. If you didn't request this, you can safely ignore this email.</p>
                </div>
                """.formatted(otp);

        Map<String, Object> payload = Map.of(
                "sender", Map.of("name", senderName, "email", senderEmail),
                "replyTo", Map.of("name", replyToName, "email", replyToEmail),
                "to", List.of(Map.of("email", recipientEmail)),
                "subject", "Your JotLine password reset code",
                "textContent", textBody,
                "htmlContent", htmlBody
        );

        try {
            restClient.post()
                    .uri("/v3/smtp/email")
                    .header("api-key", apiKey)
                    .contentType(MediaType.APPLICATION_JSON)
                    .accept(MediaType.APPLICATION_JSON)
                    .body(payload)
                    .retrieve()
                    .toBodilessEntity();
        } catch (Exception ex) {
            log.error("Brevo email delivery failed: {}", ex.getMessage());
            throw new PasswordResetException("Could not send reset email. Please try again later.");
        }
    }
}
