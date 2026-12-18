package com.jotline.backend.service;

import com.jotline.backend.model.PasswordResetToken;
import com.jotline.backend.model.User;
import com.jotline.backend.repository.PasswordResetTokenRepository;
import com.jotline.backend.repository.UserRepository;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.security.SecureRandom;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Locale;
import java.util.Optional;

@Service
public class PasswordResetService {

    private static final int OTP_EXPIRY_MINUTES = 15;
    private static final int RESEND_COOLDOWN_SECONDS = 60;
    private static final int MAX_ATTEMPTS = 5;

    private final UserRepository userRepository;
    private final PasswordResetTokenRepository tokenRepository;
    private final PasswordEncoder passwordEncoder;
    private final EmailService emailService;
    private final SecureRandom secureRandom = new SecureRandom();

    public PasswordResetService(
            UserRepository userRepository,
            PasswordResetTokenRepository tokenRepository,
            PasswordEncoder passwordEncoder,
            EmailService emailService
    ) {
        this.userRepository = userRepository;
        this.tokenRepository = tokenRepository;
        this.passwordEncoder = passwordEncoder;
        this.emailService = emailService;
    }

    @Transactional
    public void requestReset(String rawEmail) {
        String email = normalizeEmail(rawEmail);
        Optional<User> userOpt = userRepository.findByEmail(email);

        // Silent return prevents attackers from probing which emails have accounts
        if (userOpt.isEmpty()) {
            return;
        }

        User user = userOpt.get();
        Instant now = Instant.now();

        PasswordResetToken token = tokenRepository.findByUserId(user.getId())
                .orElseGet(PasswordResetToken::new);

        if (token.getCreatedAt() != null
                && token.getCreatedAt().plus(RESEND_COOLDOWN_SECONDS, ChronoUnit.SECONDS).isAfter(now)) {
            return;
        }

        String otp = String.format("%06d", secureRandom.nextInt(1_000_000));

        token.setUserId(user.getId());
        token.setCodeHash(passwordEncoder.encode(otp));
        token.setAttempts(0);
        token.setCreatedAt(now);
        token.setExpiresAt(now.plus(OTP_EXPIRY_MINUTES, ChronoUnit.MINUTES));

        // Send before committing; if Brevo fails, transaction rolls back cleanly
        emailService.sendPasswordResetOtp(user.getEmail(), otp);
        tokenRepository.save(token);
    }

    @Transactional(noRollbackFor = PasswordResetException.class)
    public void resetPassword(String rawEmail, String rawCode, String newPassword) {
        String email = normalizeEmail(rawEmail);
        String code = rawCode.trim();

        User user = userRepository.findByEmail(email)
                .orElseThrow(() -> new PasswordResetException("Invalid or expired reset code."));

        PasswordResetToken token = tokenRepository.findByUserId(user.getId())
                .orElseThrow(() -> new PasswordResetException("Invalid or expired reset code."));

        if (Instant.now().isAfter(token.getExpiresAt())) {
            tokenRepository.delete(token);
            throw new PasswordResetException("Reset code has expired. Please request a new one.");
        }

        if (!passwordEncoder.matches(code, token.getCodeHash())) {
            int nextAttempts = token.getAttempts() + 1;
            if (nextAttempts >= MAX_ATTEMPTS) {
                tokenRepository.delete(token);
                throw new PasswordResetException("Too many failed attempts. Please request a new code.");
            }
            token.setAttempts(nextAttempts);
            tokenRepository.save(token);
            throw new PasswordResetException("Invalid or expired reset code.");
        }

        user.setPasswordHash(passwordEncoder.encode(newPassword));
        userRepository.save(user);
        tokenRepository.delete(token);
    }

    private String normalizeEmail(String email) {
        return email == null ? "" : email.trim().toLowerCase(Locale.ROOT);
    }
}
