package com.jotline.backend.model;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(
        name = "pages",
        uniqueConstraints = @UniqueConstraint(columnNames = {"user_id", "page_key"})
)
public class Page {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id", nullable = false)
    private User user;

    @Column(name = "page_key", nullable = false, length = 512)
    private String pageKey;

    @Column(nullable = false, length = 1024)
    private String url;

    @Column(length = 512)
    private String title;

    @Column(name = "favicon_url", length = 1024)
    private String faviconUrl;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    public Page() {}

    @PrePersist
    @PreUpdate
    protected void onSave() {
        this.updatedAt = Instant.now();
    }

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }

    public User getUser() { return user; }
    public void setUser(User user) { this.user = user; }

    public String getPageKey() { return pageKey; }
    public void setPageKey(String pageKey) { this.pageKey = pageKey; }

    public String getUrl() { return url; }
    public void setUrl(String url) { this.url = url; }

    public String getTitle() { return title; }
    public void setTitle(String title) { this.title = title; }

    public String getFaviconUrl() { return faviconUrl; }
    public void setFaviconUrl(String faviconUrl) { this.faviconUrl = faviconUrl; }

    public Instant getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(Instant updatedAt) { this.updatedAt = updatedAt; }
}