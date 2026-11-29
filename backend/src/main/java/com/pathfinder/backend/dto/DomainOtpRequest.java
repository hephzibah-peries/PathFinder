package com.pathfinder.backend.dto;

public class DomainOtpRequest {
    private String workEmail;

    public DomainOtpRequest() {
    }

    public DomainOtpRequest(String workEmail) {
        this.workEmail = workEmail;
    }

    public String getWorkEmail() {
        return workEmail;
    }

    public void setWorkEmail(String workEmail) {
        this.workEmail = workEmail;
    }
}
