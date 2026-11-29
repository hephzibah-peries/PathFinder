package com.pathfinder.backend.dto;

public class DomainOtpConfirmRequest {
    private String otp;
    private String workEmail;

    public DomainOtpConfirmRequest() {
    }

    public DomainOtpConfirmRequest(String otp, String workEmail) {
        this.otp = otp;
        this.workEmail = workEmail;
    }

    public String getOtp() {
        return otp;
    }

    public void setOtp(String otp) {
        this.otp = otp;
    }

    public String getWorkEmail() {
        return workEmail;
    }

    public void setWorkEmail(String workEmail) {
        this.workEmail = workEmail;
    }
}
