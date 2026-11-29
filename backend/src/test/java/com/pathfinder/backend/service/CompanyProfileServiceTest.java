package com.pathfinder.backend.service;

import com.pathfinder.backend.dto.CompanyProfileDto;
import com.pathfinder.backend.entity.CompanyProfile;
import com.pathfinder.backend.entity.User;
import com.pathfinder.backend.enums.UserRole;
import com.pathfinder.backend.repository.CompanyProfileRepository;
import com.pathfinder.backend.repository.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;

import java.lang.reflect.Proxy;
import java.time.LocalDateTime;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;

class CompanyProfileServiceTest {

    private CompanyProfile companyProfile;
    private User companyUser;
    private boolean mailConfigured = false;
    private CompanyProfileService companyProfileService;

    @BeforeEach
    void setUp() {
        companyUser = new User();
        companyUser.setId(10L);
        companyUser.setEmail("recruiter@acme.org");
        companyUser.setRole(UserRole.COMPANY);

        companyProfile = CompanyProfile.builder()
                .id(1L)
                .user(companyUser)
                .companyName("Acme Corp")
                .industry("Technology")
                .description("Top tech solutions provider")
                .website("https://www.acme.org/about")
                .verified(false)
                .build();

        UserRepository fakeUserRepo = (UserRepository) Proxy.newProxyInstance(
                UserRepository.class.getClassLoader(),
                new Class<?>[]{UserRepository.class},
                (proxy, method, args) -> {
                    if ("findByEmail".equals(method.getName())) {
                        String email = (String) args[0];
                        return companyUser != null && companyUser.getEmail().equalsIgnoreCase(email)
                                ? Optional.of(companyUser) : Optional.empty();
                    }
                    return null;
                }
        );

        CompanyProfileRepository fakeProfileRepo = (CompanyProfileRepository) Proxy.newProxyInstance(
                CompanyProfileRepository.class.getClassLoader(),
                new Class<?>[]{CompanyProfileRepository.class},
                (proxy, method, args) -> {
                    if ("findByUserId".equals(method.getName())) {
                        return Optional.ofNullable(companyProfile);
                    }
                    if ("save".equals(method.getName())) {
                        return args[0];
                    }
                    return null;
                }
        );

        NotificationService fakeNotificationService = new NotificationService(null, null, null) {
            @Override
            public boolean isMailConfigured() {
                return mailConfigured;
            }

            @Override
            public void sendCompanyVerificationOtpEmail(String toEmail, String companyName, String otp) {
                // no-op
            }
        };

        companyProfileService = new CompanyProfileService(fakeProfileRepo, fakeUserRepo, fakeNotificationService);
    }

    @Test
    void testExtractDomain() {
        assertEquals("acme.org", CompanyProfileService.extractDomain("https://www.acme.org/careers?ref=1#top"));
        assertEquals("uber.com", CompanyProfileService.extractDomain("http://uber.com:8080/jobs"));
        assertEquals("google.com", CompanyProfileService.extractDomain("www.google.com"));
        assertEquals("github.io", CompanyProfileService.extractDomain("github.io"));
        assertNull(CompanyProfileService.extractDomain(""));
        assertNull(CompanyProfileService.extractDomain(null));
    }

    @Test
    void testNoFakeAutoVerificationOnUpdate() {
        CompanyProfileDto updateDto = CompanyProfileDto.builder()
                .companyName("Acme Corp")
                .industry("Software")
                .description("Complete description")
                .website("https://acme.org")
                .build();

        CompanyProfileDto result = companyProfileService.updateProfile("recruiter@acme.org", updateDto);
        assertNotNull(result);
        assertFalse(result.getVerified(), "Profile must remain unverified until domain OTP confirmation");
    }

    @Test
    void testSendOtpRejectsPublicEmailProvider() {
        ResponseStatusException ex = assertThrows(ResponseStatusException.class, () ->
                companyProfileService.sendDomainOtp("recruiter@acme.org", "acme_recruiter@gmail.com"));

        assertTrue(ex.getReason().contains("Public email providers (@gmail.com) cannot be used"));
    }

    @Test
    void testSendOtpRejectsDomainMismatch() {
        ResponseStatusException ex = assertThrows(ResponseStatusException.class, () ->
                companyProfileService.sendDomainOtp("recruiter@acme.org", "hr@othercorp.com"));

        assertTrue(ex.getReason().contains("does not match company website domain"));
    }

    @Test
    void testSendOtpSuccessWithMatchingDomain() {
        mailConfigured = false;

        Map<String, Object> response = companyProfileService.sendDomainOtp("recruiter@acme.org", "careers@acme.org");

        assertNotNull(response);
        assertTrue(response.get("message").toString().contains("Verification code sent to careers@acme.org"));
        assertNotNull(response.get("devFallbackOtp"), "Dev fallback OTP should be present when mail is not configured");

        assertNotNull(companyProfile.getVerificationOtp());
        assertNotNull(companyProfile.getOtpExpiresAt());
        assertEquals("careers@acme.org", companyProfile.getVerifiedWorkEmail());
    }

    @Test
    void testConfirmOtpSuccess() {
        companyProfile.setVerificationOtp("123456");
        companyProfile.setOtpExpiresAt(LocalDateTime.now().plusMinutes(10));
        companyProfile.setVerifiedWorkEmail("careers@acme.org");
        companyProfile.setVerified(false);

        CompanyProfileDto result = companyProfileService.confirmDomainOtp("recruiter@acme.org", "123456", "careers@acme.org");

        assertTrue(result.getVerified(), "Profile must be verified after valid OTP confirmation");
        assertEquals("careers@acme.org", result.getVerifiedWorkEmail());
        assertNull(companyProfile.getVerificationOtp());
        assertNull(companyProfile.getOtpExpiresAt());
    }

    @Test
    void testConfirmOtpFailsWithInvalidCode() {
        companyProfile.setVerificationOtp("123456");
        companyProfile.setOtpExpiresAt(LocalDateTime.now().plusMinutes(10));

        ResponseStatusException ex = assertThrows(ResponseStatusException.class, () ->
                companyProfileService.confirmDomainOtp("recruiter@acme.org", "999999", "careers@acme.org"));

        assertTrue(ex.getReason().contains("Invalid verification code"));
        assertFalse(companyProfile.getVerified());
    }

    @Test
    void testConfirmOtpFailsWhenExpired() {
        companyProfile.setVerificationOtp("123456");
        companyProfile.setOtpExpiresAt(LocalDateTime.now().minusMinutes(1));

        ResponseStatusException ex = assertThrows(ResponseStatusException.class, () ->
                companyProfileService.confirmDomainOtp("recruiter@acme.org", "123456", "careers@acme.org"));

        assertTrue(ex.getReason().contains("expired"));
        assertFalse(companyProfile.getVerified());
    }

    @Test
    void testWebsiteDomainChangeResetsVerifiedStatus() {
        companyProfile.setVerified(true);
        companyProfile.setVerifiedWorkEmail("recruiter@acme.org");

        CompanyProfileDto updateDto = CompanyProfileDto.builder()
                .website("https://brandnewdomain.com")
                .build();

        CompanyProfileDto result = companyProfileService.updateProfile("recruiter@acme.org", updateDto);

        assertFalse(result.getVerified(), "Changing website domain must reset verified status");
        assertNull(companyProfile.getVerifiedWorkEmail(), "Verified work email must be cleared");
    }

    @Test
    void testUploadLogoSuccess() {
        org.springframework.mock.web.MockMultipartFile mockFile = new org.springframework.mock.web.MockMultipartFile(
                "file", "logo.png", "image/png", new byte[]{1, 2, 3, 4}
        );

        CompanyProfileDto result = companyProfileService.uploadLogo("recruiter@acme.org", mockFile);
        assertNotNull(result);
        assertNotNull(result.getLogoUrl());
        assertTrue(result.getLogoUrl().startsWith("data:image/png;base64,"));
        assertEquals(result.getLogoUrl(), companyProfile.getLogoUrl());
    }

    @Test
    void testUploadLogoRejectsInvalidFormat() {
        org.springframework.mock.web.MockMultipartFile mockFile = new org.springframework.mock.web.MockMultipartFile(
                "file", "script.exe", "application/octet-stream", new byte[]{1, 2, 3}
        );

        ResponseStatusException ex = assertThrows(ResponseStatusException.class, () ->
                companyProfileService.uploadLogo("recruiter@acme.org", mockFile));
        assertTrue(ex.getReason().contains("Invalid image format"));
    }

    @Test
    void testUploadLogoRejectsFilesOver10MB() {
        byte[] oversized = new byte[10 * 1024 * 1024 + 1];
        org.springframework.mock.web.MockMultipartFile mockFile = new org.springframework.mock.web.MockMultipartFile(
                "file", "large.png", "image/png", oversized
        );

        ResponseStatusException ex = assertThrows(ResponseStatusException.class, () ->
                companyProfileService.uploadLogo("recruiter@acme.org", mockFile));
        assertEquals(org.springframework.http.HttpStatus.BAD_REQUEST, ex.getStatusCode());
        assertTrue(ex.getReason().contains("10MB"));
    }

    @Test
    void testRemoveLogo() {
        companyProfile.setLogoUrl("data:image/png;base64,AAAA");

        CompanyProfileDto result = companyProfileService.removeLogo("recruiter@acme.org");
        assertNotNull(result);
        assertNull(result.getLogoUrl());
        assertNull(companyProfile.getLogoUrl());
    }
}
