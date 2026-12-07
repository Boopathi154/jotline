package com.jotline.backend.repository;

import com.jotline.backend.model.Highlight;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;

public interface HighlightRepository extends JpaRepository<Highlight, String> {
    List<Highlight> findByPageIdOrderByCreatedAtAsc(Long pageId);
    List<Highlight> findByPageUserIdOrderByCreatedAtDesc(Long userId);
    void deleteByPageId(Long pageId);
}