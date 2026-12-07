package com.jotline.backend.repository;

import com.jotline.backend.model.Page;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.Optional;

public interface PageRepository extends JpaRepository<Page, Long> {
    Optional<Page> findByUserIdAndPageKey(Long userId, String pageKey);
    List<Page> findByUserIdOrderByUpdatedAtDesc(Long userId);
}