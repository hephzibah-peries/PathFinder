package com.pathfinder.backend.entity;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.persistence.*;
import java.time.LocalDateTime;

@Entity
@Table(name = "company_profiles")
public class CompanyProfile {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @OneToOne
    @JoinColumn(name = "user_id", nullable = false, unique = true)
    private User user;

    private String companyName;
    private String industry;

    @Column(columnDefinition = "TEXT")
    private String description;

    @Column(columnDefinition = "TEXT")
    private String logoUrl;

    private String website;

    private Boolean verified = false;

    private String verifiedWorkEmail;

    @JsonIgnore
    private String verificationOtp;

    @JsonIgnore
    private LocalDateTime otpExpiresAt;

    public CompanyProfile() {
    }

    public CompanyProfile(Long id, User user, String companyName, String industry, String description,
                          String website, Boolean verified) {
        this(id, user, companyName, industry, description, website, verified, null, null, null, null);
    }

    public CompanyProfile(Long id, User user, String companyName, String industry, String description,
                          String website, Boolean verified, String verifiedWorkEmail, String verificationOtp,
                          LocalDateTime otpExpiresAt) {
        this(id, user, companyName, industry, description, website, verified, verifiedWorkEmail, verificationOtp, otpExpiresAt, null);
    }

    public CompanyProfile(Long id, User user, String companyName, String industry, String description,
                          String website, Boolean verified, String verifiedWorkEmail, String verificationOtp,
                          LocalDateTime otpExpiresAt, String logoUrl) {
        this.id = id;
        this.user = user;
        this.companyName = companyName;
        this.industry = industry;
        this.description = description;
        this.website = website;
        this.verified = verified;
        this.verifiedWorkEmail = verifiedWorkEmail;
        this.verificationOtp = verificationOtp;
        this.otpExpiresAt = otpExpiresAt;
        this.logoUrl = logoUrl;
    }

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }
    public User getUser() { return user; }
    public void setUser(User user) { this.user = user; }
    public String getCompanyName() { return companyName; }
    public void setCompanyName(String companyName) { this.companyName = companyName; }
    public String getIndustry() { return industry; }
    public void setIndustry(String industry) { this.industry = industry; }
    public String getDescription() { return description; }
    public void setDescription(String description) { this.description = description; }
    public String getLogoUrl() { return logoUrl; }
    public void setLogoUrl(String logoUrl) { this.logoUrl = logoUrl; }
    public String getWebsite() { return website; }
    public void setWebsite(String website) { this.website = website; }
    public Boolean getVerified() { return verified; }
    public void setVerified(Boolean verified) { this.verified = verified; }
    public String getVerifiedWorkEmail() { return verifiedWorkEmail; }
    public void setVerifiedWorkEmail(String verifiedWorkEmail) { this.verifiedWorkEmail = verifiedWorkEmail; }
    public String getVerificationOtp() { return verificationOtp; }
    public void setVerificationOtp(String verificationOtp) { this.verificationOtp = verificationOtp; }
    public LocalDateTime getOtpExpiresAt() { return otpExpiresAt; }
    public void setOtpExpiresAt(LocalDateTime otpExpiresAt) { this.otpExpiresAt = otpExpiresAt; }

    public static Builder builder() { return new Builder(); }

    public static class Builder {
        private Long id;
        private User user;
        private String companyName;
        private String industry;
        private String description;
        private String logoUrl;
        private String website;
        private Boolean verified = false;
        private String verifiedWorkEmail;
        private String verificationOtp;
        private LocalDateTime otpExpiresAt;

        public Builder id(Long id) { this.id = id; return this; }
        public Builder user(User user) { this.user = user; return this; }
        public Builder companyName(String companyName) { this.companyName = companyName; return this; }
        public Builder industry(String industry) { this.industry = industry; return this; }
        public Builder description(String description) { this.description = description; return this; }
        public Builder logoUrl(String logoUrl) { this.logoUrl = logoUrl; return this; }
        public Builder website(String website) { this.website = website; return this; }
        public Builder verified(Boolean verified) { this.verified = verified; return this; }
        public Builder verifiedWorkEmail(String verifiedWorkEmail) { this.verifiedWorkEmail = verifiedWorkEmail; return this; }
        public Builder verificationOtp(String verificationOtp) { this.verificationOtp = verificationOtp; return this; }
        public Builder otpExpiresAt(LocalDateTime otpExpiresAt) { this.otpExpiresAt = otpExpiresAt; return this; }
        public CompanyProfile build() {
            return new CompanyProfile(id, user, companyName, industry, description, website, verified,
                    verifiedWorkEmail, verificationOtp, otpExpiresAt, logoUrl);
        }
    }
}