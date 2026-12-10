package com.jotline.backend.repository;

import com.jotline.backend.model.Highlight;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

public interface HighlightRepository extends JpaRepository<Highlight, String> {
    Optional<Highlight> findByIdAndPageUserId(String id, Long userId);
    List<Highlight> findByPageIdOrderByCreatedAtAsc(Long pageId);
    long countByPageId(Long pageId);

    @Query("""
            SELECT h FROM Highlight h
            JOIN FETCH h.page p
            LEFT JOIN FETCH h.tags
            WHERE p.user.id = :userId
              AND (:pageKey IS NULL OR p.pageKey = :pageKey)
              AND (:style IS NULL OR LOWER(h.style) = :style)
              AND (:color IS NULL OR LOWER(h.color) = :color)
              AND (:tag IS NULL OR EXISTS (
                    SELECT 1 FROM Highlight h2 JOIN h2.tags t2
                    WHERE h2.id = h.id AND t2.name = :tag
                  ))
              AND (:query IS NULL OR (
                    LOWER(h.text) LIKE CONCAT('%', :query, '%')
                    OR LOWER(COALESCE(h.note, '')) LIKE CONCAT('%', :query, '%')
                    OR EXISTS (
                        SELECT 1 FROM Highlight h3 JOIN h3.tags t3
                        WHERE h3.id = h.id AND LOWER(t3.name) LIKE CONCAT('%', :query, '%')
                    )
                  ))
            """)
    List<Highlight> searchHighlights(
            @Param("userId") Long userId,
            @Param("pageKey") String pageKey,
            @Param("style") String style,
            @Param("color") String color,
            @Param("tag") String tag,
            @Param("query") String query,
            Sort sort
    );

    @Query("""
            SELECT h FROM Highlight h
            JOIN FETCH h.page p
            LEFT JOIN FETCH h.tags
            WHERE p.user.id = :userId
            ORDER BY p.updatedAt DESC, h.createdAt ASC
            """)
    List<Highlight> findAllByUserIdWithPageAndTags(@Param("userId") Long userId);
}