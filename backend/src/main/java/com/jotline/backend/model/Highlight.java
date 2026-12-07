package com.jotline.backend.model;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.HashSet;
import java.util.Set;
import java.util.UUID;

@Entity
@Table(name = "highlights")
public class Highlight {

    @Id
    @Column(length = 36)
    private String id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "page_id", nullable = false)
    private Page page;

    @Column(nullable = false, columnDefinition = "TEXT")
    private String text;

    @Column(length = 64)
    private String prefix;

    @Column(length = 64)
    private String suffix;

    @Column(nullable = false, length = 16)
    private String color = "#fdd835";

    @Column(nullable = false, length = 16)
    private String style = "highlight";

    @Column(columnDefinition = "TEXT")
    private String note = "";

    @ManyToMany(fetch = FetchType.LAZY)
    @JoinTable(
            name = "highlight_tags",
            joinColumns = @JoinColumn(name = "highlight_id"),
            inverseJoinColumns = @JoinColumn(name = "tag_id")
    )
    private Set<Tag> tags = new HashSet<>();

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    public Highlight() {}

    @PrePersist
    protected void onCreate() {
        if (this.id == null || this.id.isBlank()) {
            this.id = UUID.randomUUID().toString();
        }
        if (this.createdAt == null) {
            this.createdAt = Instant.now();
        }
    }

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }

    public Page getPage() { return page; }
    public void setPage(Page page) { this.page = page; }

    public String getText() { return text; }
    public void setText(String text) { this.text = text; }

    public String getPrefix() { return prefix; }
    public void setPrefix(String prefix) { this.prefix = prefix; }

    public String getSuffix() { return suffix; }
    public void setSuffix(String suffix) { this.suffix = suffix; }

    public String getColor() { return color; }
    public void setColor(String color) { this.color = color; }

    public String getStyle() { return style; }
    public void setStyle(String style) { this.style = style; }

    public String getNote() { return note; }
    public void setNote(String note) { this.note = note; }

    public Set<Tag> getTags() { return tags; }
    public void setTags(Set<Tag> tags) { this.tags = tags; }

    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
}