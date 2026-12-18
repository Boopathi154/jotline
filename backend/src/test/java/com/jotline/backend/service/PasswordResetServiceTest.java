package com.jotline.backend.service;

import com.jotline.backend.model.PasswordResetToken;
import com.jotline.backend.model.User;
import com.jotline.backend.repository.PasswordResetTokenRepository;
import com.jotline.backend.repository.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class PasswordResetServiceTest {

    @Mock
    private UserRepository userRepository;

    @Mock
    private PasswordResetTokenRepository tokenRepository;

    @Mock
    private EmailService emailService;

    private PasswordEncoder passwordEncoder;
    private PasswordResetService service;

    @BeforeEach
    void setUp() {
        passwordEncoder = new BCryptPasswordEncoder();
        service = new PasswordResetService(userRepository, tokenRepository, passwordEncoder, emailService);
    }

    private User makeUser(Long id, String email) {
        User u = new User();
        u.setId(id);
        u.setEmail(email);
        u.setPasswordHash(passwordEncoder.encode("oldpass123"));
        return u;
    }

    @Test
    void requestReset_unknownEmail_returnsSilentlyWithoutSendingEmail() {
        when(userRepository.findByEmail("nobody@example.com")).thenReturn(Optional.empty());

        assertDoesNotThrow(() -> service.requestReset("  Nobody@Example.com  "));

        verify(emailService, never()).sendPasswordResetOtp(anyString(), anyString());
        verify(tokenRepository, never()).save(any());
    }

    @Test
    void requestReset_registeredUser_hashesOtpAndSendsEmail() {
        User user = makeUser(1L, "alice@example.com");
        when(userRepository.findByEmail("alice@example.com")).thenReturn(Optional.of(user));
        when(tokenRepository.findByUserId(1L)).thenReturn(Optional.empty());

        service.requestReset("alice@example.com");

        ArgumentCaptor<String> otpCaptor = ArgumentCaptor.forClass(String.class);
        verify(emailService).sendPasswordResetOtp(eq("alice@example.com"), otpCaptor.capture());

        String sentOtp = otpCaptor.getValue();
        assertTrue(sentOtp.matches("^\\d{6}$"), "OTP must be 6 digits");

        ArgumentCaptor<PasswordResetToken> tokenCaptor = ArgumentCaptor.forClass(PasswordResetToken.class);
        verify(tokenRepository).save(tokenCaptor.capture());

        PasswordResetToken saved = tokenCaptor.getValue();
        assertEquals(1L, saved.getUserId());
        assertNotEquals(sentOtp, saved.getCodeHash(), "OTP must be stored as a hash, not plaintext");
        assertTrue(passwordEncoder.matches(sentOtp, saved.getCodeHash()));
        assertEquals(0, saved.getAttempts());
    }

    @Test
    void requestReset_withinResendCooldown_skipsSendingDuplicateEmail() {
        User user = makeUser(1L, "alice@example.com");
        PasswordResetToken recentToken = new PasswordResetToken();
        recentToken.setUserId(1L);
        recentToken.setCreatedAt(Instant.now().minus(10, ChronoUnit.SECONDS));
        recentToken.setExpiresAt(Instant.now().plus(14, ChronoUnit.MINUTES));

        when(userRepository.findByEmail("alice@example.com")).thenReturn(Optional.of(user));
        when(tokenRepository.findByUserId(1L)).thenReturn(Optional.of(recentToken));

        service.requestReset("alice@example.com");

        verify(emailService, never()).sendPasswordResetOtp(anyString(), anyString());
        verify(tokenRepository, never()).save(any());
    }

    @Test
    void resetPassword_validOtp_updatesPasswordAndDeletesToken() {
        User user = makeUser(1L, "alice@example.com");
        PasswordResetToken token = new PasswordResetToken();
        token.setUserId(1L);
        token.setCodeHash(passwordEncoder.encode("123456"));
        token.setCreatedAt(Instant.now());
        token.setExpiresAt(Instant.now().plus(10, ChronoUnit.MINUTES));

        when(userRepository.findByEmail("alice@example.com")).thenReturn(Optional.of(user));
        when(tokenRepository.findByUserId(1L)).thenReturn(Optional.of(token));

        service.resetPassword("alice@example.com", "123456", "brandNewPass1");

        assertTrue(passwordEncoder.matches("brandNewPass1", user.getPasswordHash()));
        verify(userRepository).save(user);
        verify(tokenRepository).delete(token);
    }

    @Test
    void resetPassword_wrongOtpBeforeLimit_incrementsAttempts() {
        User user = makeUser(1L, "alice@example.com");
        PasswordResetToken token = new PasswordResetToken();
        token.setUserId(1L);
        token.setCodeHash(passwordEncoder.encode("123456"));
        token.setAttempts(2);
        token.setExpiresAt(Instant.now().plus(10, ChronoUnit.MINUTES));

        when(userRepository.findByEmail("alice@example.com")).thenReturn(Optional.of(user));
        when(tokenRepository.findByUserId(1L)).thenReturn(Optional.of(token));

        PasswordResetException ex = assertThrows(
                PasswordResetException.class,
                () -> service.resetPassword("alice@example.com", "000000", "brandNewPass1")
        );

        assertEquals("Invalid or expired reset code.", ex.getMessage());
        assertEquals(3, token.getAttempts());
        verify(tokenRepository).save(token);
        verify(tokenRepository, never()).delete(any());
    }

    @Test
    void resetPassword_fifthWrongOtp_deletesTokenAndBurnsOtp() {
        User user = makeUser(1L, "alice@example.com");
        PasswordResetToken token = new PasswordResetToken();
        token.setUserId(1L);
        token.setCodeHash(passwordEncoder.encode("123456"));
        token.setAttempts(4);
        token.setExpiresAt(Instant.now().plus(10, ChronoUnit.MINUTES));

        when(userRepository.findByEmail("alice@example.com")).thenReturn(Optional.of(user));
        when(tokenRepository.findByUserId(1L)).thenReturn(Optional.of(token));

        PasswordResetException ex = assertThrows(
                PasswordResetException.class,
                () -> service.resetPassword("alice@example.com", "000000", "brandNewPass1")
        );

        assertEquals("Too many failed attempts. Please request a new code.", ex.getMessage());
        verify(tokenRepository).delete(token);
        verify(userRepository, never()).save(any());
    }

    @Test
    void resetPassword_expiredOtp_deletesTokenAndRejects() {
        User user = makeUser(1L, "alice@example.com");
        PasswordResetToken token = new PasswordResetToken();
        token.setUserId(1L);
        token.setCodeHash(passwordEncoder.encode("123456"));
        token.setExpiresAt(Instant.now().minus(1, ChronoUnit.MINUTES));

        when(userRepository.findByEmail("alice@example.com")).thenReturn(Optional.of(user));
        when(tokenRepository.findByUserId(1L)).thenReturn(Optional.of(token));

        PasswordResetException ex = assertThrows(
                PasswordResetException.class,
                () -> service.resetPassword("alice@example.com", "123456", "brandNewPass1")
        );

        assertEquals("Reset code has expired. Please request a new one.", ex.getMessage());
        verify(tokenRepository).delete(token);
        verify(userRepository, never()).save(any());
    }
}
