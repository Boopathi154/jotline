package com.jotline.backend;

import com.jayway.jsonpath.JsonPath;
import com.jotline.backend.service.EmailService;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@TestPropertySource(locations = "classpath:application-test.properties")
class JotLineApiIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private EmailService emailService;

    private String registerAndGetToken(String email, String password) throws Exception {
        MvcResult result = mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"email":"%s","password":"%s"}
                                """.formatted(email, password)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.token").isNotEmpty())
                .andReturn();

        return JsonPath.read(result.getResponse().getContentAsString(), "$.token");
    }

    @Test
    void healthEndpoint_isPublicAndReturnsUp() throws Exception {
        mockMvc.perform(get("/api/health"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("UP"))
                .andExpect(jsonPath("$.app").value("JotLine"));
    }

    @Test
    void protectedEndpoint_withoutJwt_returns401Json() throws Exception {
        mockMvc.perform(get("/api/highlights"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error").value("Unauthorized"));
    }

    @Test
    void authAndPasswordResetFlow_worksEndToEnd() throws Exception {
        String email = "reset-flow@example.com";
        registerAndGetToken(email, "initialPass1");

        // 1. Trigger OTP email
        mockMvc.perform(post("/api/auth/forgot-password")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"email":"%s"}
                                """.formatted(email)))
                .andExpect(status().isOk());

        ArgumentCaptor<String> otpCaptor = ArgumentCaptor.forClass(String.class);
        verify(emailService).sendPasswordResetOtp(eq(email), otpCaptor.capture());
        String otp = otpCaptor.getValue();

        // 2. Reset password using captured OTP
        mockMvc.perform(post("/api/auth/reset-password")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"email":"%s","code":"%s","newPassword":"updatedPass2"}
                                """.formatted(email, otp)))
                .andExpect(status().isOk());

        // 3. Old password must fail
        mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"email":"%s","password":"initialPass1"}
                                """.formatted(email)))
                .andExpect(status().isUnauthorized());

        // 4. New password must succeed
        mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"email":"%s","password":"updatedPass2"}
                                """.formatted(email)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.token").isNotEmpty());
    }

    @Test
    void passwordReset_fiveWrongOtps_persistsAttemptsAndBurnsToken() throws Exception {
        String email = "otp-lockout@example.com";
        registerAndGetToken(email, "initialPass1");

        mockMvc.perform(post("/api/auth/forgot-password")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"email":"%s"}
                                """.formatted(email)))
                .andExpect(status().isOk());

        ArgumentCaptor<String> otpCaptor = ArgumentCaptor.forClass(String.class);
        verify(emailService).sendPasswordResetOtp(eq(email), otpCaptor.capture());
        String realOtp = otpCaptor.getValue();
        String wrongOtp = realOtp.equals("000000") ? "111111" : "000000";

        // Attempts 1–4: invalid code
        for (int i = 1; i <= 4; i++) {
            mockMvc.perform(post("/api/auth/reset-password")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {"email":"%s","code":"%s","newPassword":"updatedPass2"}
                                    """.formatted(email, wrongOtp)))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.error").value("Invalid or expired reset code."));
        }

        // Attempt 5: token is deleted
        mockMvc.perform(post("/api/auth/reset-password")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"email":"%s","code":"%s","newPassword":"updatedPass2"}
                                """.formatted(email, wrongOtp)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Too many failed attempts. Please request a new code."));

        // Even the real OTP no longer works after burnout
        mockMvc.perform(post("/api/auth/reset-password")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"email":"%s","code":"%s","newPassword":"updatedPass2"}
                                """.formatted(email, realOtp)))
                .andExpect(status().isBadRequest());

        // Account itself is NOT locked—existing password still signs in fine
        mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"email":"%s","password":"initialPass1"}
                                """.formatted(email)))
                .andExpect(status().isOk());
    }

    @Test
    void highlightsCrudAndIdorIsolation_enforcedAcrossUsers() throws Exception {
        String ownerToken = registerAndGetToken("owner@example.com", "pass1234");
        String attackerToken = registerAndGetToken("attacker@example.com", "pass1234");

        String sharedId = "hl-idor-test-001";

        // Owner creates a highlight with tags + invalid hex (should normalize to #fdd835)
        mockMvc.perform(post("/api/highlights")
                        .header("Authorization", "Bearer " + ownerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "id": "%s",
                                  "pageKey": "https://example.com/article",
                                  "url": "https://example.com/article",
                                  "title": "Example Article",
                                  "text": "Important quote here",
                                  "color": "not-a-hex",
                                  "style": "highlight",
                                  "note": "Initial note",
                                  "tags": ["#Spring Boot", "JAVA"]
                                }
                                """.formatted(sharedId)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.id").value(sharedId))
                .andExpect(jsonPath("$.color").value("#fdd835"))
                .andExpect(jsonPath("$.tags[0]").value("java"))
                .andExpect(jsonPath("$.tags[1]").value("spring-boot"));

        // Attacker cannot see owner's highlights
        mockMvc.perform(get("/api/highlights")
                        .header("Authorization", "Bearer " + attackerToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));

        // Attacker cannot overwrite owner's highlight by reusing the same ID (409 Conflict)
        mockMvc.perform(post("/api/highlights")
                        .header("Authorization", "Bearer " + attackerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "id": "%s",
                                  "pageKey": "https://evil.com/page",
                                  "url": "https://evil.com/page",
                                  "text": "Hijacked"
                                }
                                """.formatted(sharedId)))
                .andExpect(status().isConflict());

        // Attacker cannot patch or delete owner's highlight (404 Not Found)
        mockMvc.perform(patch("/api/highlights/" + sharedId)
                        .header("Authorization", "Bearer " + attackerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"note":"Tampered"}
                                """))
                .andExpect(status().isNotFound());

        mockMvc.perform(delete("/api/highlights/" + sharedId)
                        .header("Authorization", "Bearer " + attackerToken))
                .andExpect(status().isNotFound());

        // Owner can patch and delete cleanly
        mockMvc.perform(patch("/api/highlights/" + sharedId)
                        .header("Authorization", "Bearer " + ownerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"note":"Updated note","style":"underline"}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.note").value("Updated note"))
                .andExpect(jsonPath("$.style").value("underline"));

        mockMvc.perform(delete("/api/highlights/" + sharedId)
                        .header("Authorization", "Bearer " + ownerToken))
                .andExpect(status().isNoContent());
    }
}
