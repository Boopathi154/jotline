package com.jotline.backend.repository;

import com.jotline.backend.model.Highlight;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.Optional;

public interface HighlightRepository extends JpaRepository<Highlight, String> {
    Optional<Highlight> findByIdAndPageUserId(String id, Long userId);
    List<Highlight> findByPageIdOrderByCreatedAtAsc(Long pageId);
    List<Highlight> findByPageUserIdOrderByCreatedAtDesc(Long userId);
    long countByPageId(Long pageId);
}