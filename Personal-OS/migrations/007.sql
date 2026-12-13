ALTER TABLE inbox ADD COLUMN opened INTEGER NOT NULL DEFAULT 0 CHECK(opened IN (0,1));
ALTER TABLE inbox ADD COLUMN sent_day TEXT;
-- Version 006 never recorded opens. Keep completed or annotated work visible.
UPDATE inbox SET opened=1 WHERE author <> 'Gmail' OR kind <> 'mail'
 OR EXISTS (SELECT 1 FROM personal_tasks t WHERE t.source_id=inbox.id
            AND (t.done=1 OR t.description<>''));
