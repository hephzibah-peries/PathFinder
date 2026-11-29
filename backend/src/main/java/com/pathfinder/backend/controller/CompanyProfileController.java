package com.pathfinder.backend.controller;

import com.pathfinder.backend.dto.CompanyProfileDto;
import com.pathfinder.backend.dto.DomainOtpConfirmRequest;
import com.pathfinder.backend.dto.DomainOtpRequest;
import com.pathfinder.backend.service.CompanyProfileService;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

import java.util.Map;

@RestController
@RequestMapping({"/api/companies", "/api/company"})
public class CompanyProfileController {

    private final CompanyProfileService companyProfileService;

    public CompanyProfileController(CompanyProfileService companyProfileService) {
        this.companyProfileService = companyProfileService;
    }

    @GetMapping({"/me", "/profile"})
    @PreAuthorize("hasAnyRole('COMPANY', 'ADMIN')")
    public ResponseEntity<CompanyProfileDto> getMyProfile(Authentication authentication) {
        if (authentication == null || authentication.getName() == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "User not authenticated");
        }
        return ResponseEntity.ok(companyProfileService.getProfileByEmail(authentication.getName()));
    }

    @PutMapping({"/me", "/profile"})
    @PreAuthorize("hasAnyRole('COMPANY', 'ADMIN')")
    public ResponseEntity<CompanyProfileDto> updateMyProfile(
            Authentication authentication,
            @RequestBody CompanyProfileDto dto) {
        if (authentication == null || authentication.getName() == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "User not authenticated");
        }
        return ResponseEntity.ok(companyProfileService.updateProfile(authentication.getName(), dto));
    }

    @PostMapping({"/profile/verify-domain/send-otp", "/verify-domain/send-otp"})
    @PreAuthorize("hasAnyRole('COMPANY', 'ADMIN')")
    public ResponseEntity<Map<String, Object>> sendDomainOtp(
            Authentication authentication,
            @RequestBody DomainOtpRequest request) {
        if (authentication == null || authentication.getName() == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "User not authenticated");
        }
        String workEmail = request != null ? request.getWorkEmail() : null;
        return ResponseEntity.ok(companyProfileService.sendDomainOtp(authentication.getName(), workEmail));
    }

    @PostMapping({"/profile/verify-domain/confirm-otp", "/verify-domain/confirm-otp"})
    @PreAuthorize("hasAnyRole('COMPANY', 'ADMIN')")
    public ResponseEntity<CompanyProfileDto> confirmDomainOtp(
            Authentication authentication,
            @RequestBody DomainOtpConfirmRequest request) {
        if (authentication == null || authentication.getName() == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "User not authenticated");
        }
        String otp = request != null ? request.getOtp() : null;
        String workEmail = request != null ? request.getWorkEmail() : null;
        return ResponseEntity.ok(companyProfileService.confirmDomainOtp(authentication.getName(), otp, workEmail));
    }

    @PostMapping(value = {"/profile/logo", "/logo"}, consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @PreAuthorize("hasAnyRole('COMPANY', 'ADMIN')")
    public ResponseEntity<CompanyProfileDto> uploadLogo(
            Authentication authentication,
            @RequestParam("file") MultipartFile file) {
        if (authentication == null || authentication.getName() == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "User not authenticated");
        }
        return ResponseEntity.ok(companyProfileService.uploadLogo(authentication.getName(), file));
    }

    @PostMapping({"/profile/logo/url", "/logo/url"})
    @PreAuthorize("hasAnyRole('COMPANY', 'ADMIN')")
    public ResponseEntity<CompanyProfileDto> setLogoUrl(
            Authentication authentication,
            @RequestBody Map<String, String> request) {
        if (authentication == null || authentication.getName() == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "User not authenticated");
        }
        String logoUrl = request != null ? request.get("logoUrl") : null;
        return ResponseEntity.ok(companyProfileService.updateLogoUrl(authentication.getName(), logoUrl));
    }

    @DeleteMapping({"/profile/logo", "/logo"})
    @PreAuthorize("hasAnyRole('COMPANY', 'ADMIN')")
    public ResponseEntity<CompanyProfileDto> removeLogo(Authentication authentication) {
        if (authentication == null || authentication.getName() == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "User not authenticated");
        }
        return ResponseEntity.ok(companyProfileService.removeLogo(authentication.getName()));
    }
}
