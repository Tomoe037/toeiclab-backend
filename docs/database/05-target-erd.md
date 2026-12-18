# ToeicLab ERD

## AS-IS • VERIFIED • 11 bảng và 13 FK

~~~mermaid
erDiagram
vocabulary_sets ||--o{ vocabulary_words : contains
vocabulary_words ||--o{ vocabulary_part_mappings : maps
vocabulary_sets ||--o{ learning_sessions : supplies
learning_sessions ||--o{ learning_session_words : includes
vocabulary_words ||--o{ learning_session_words : linked
learning_sessions ||--o{ generated_contents : creates
generated_contents ||--o{ generated_questions : asks
generated_contents ||--o{ generated_media : owns
generated_questions |o--o{ generated_media : optional
learning_sessions ||--o{ practice_attempts : runs
generated_contents ||--o{ practice_attempts : covers
vocabulary_words ||--o| vocabulary_progress : measures
vocabulary_progress ||--o{ review_schedules : schedules
~~~

## TO-BE • PROPOSAL — REQUIRES APPROVAL • 18 bảng và 26 FK

~~~mermaid
erDiagram
vocabulary_sets ||--o{ vocabulary_words : contains
vocabulary_words ||--o{ vocabulary_part_mappings : maps
vocabulary_sets ||--o{ learning_sessions : supplies
learning_sessions ||--o{ learning_session_words : includes
vocabulary_words ||--o{ learning_session_words : linked
learning_sessions ||--o{ generated_contents : creates
generated_contents ||--o{ generated_questions : asks
generated_contents ||--o{ generated_media : owns
generated_questions |o--o{ generated_media : optional
learning_sessions |o--o{ practice_attempts : runs
generated_contents |o--o{ practice_attempts : covers
vocabulary_words ||--o| vocabulary_progress : measures
vocabulary_progress ||--o{ review_schedules : schedules
users ||--o{ auth_identities : authenticates
users ||--o{ vocabulary_sets : owns
users ||--o{ learning_sessions : studies
users ||--o{ review_sessions : reviews
users ||--o{ study_events : records
users ||--o{ practice_attempts : submits
users ||--o{ exams : authors
exams ||--o{ exam_groups : publishes
exams |o--o{ practice_attempts : tests
practice_attempts ||--o{ attempt_items : freezes
generated_questions |o--o{ attempt_items : generated
exam_groups |o--o{ attempt_items : catalogue
vocabulary_words |o--o{ vocabulary_words : canonical
~~~

Cạnh tùy chọn phía cha tương ứng FK nullable. XOR giữa exam và session ở attempt, giữa question và group ở item do constraint và service kiểm tra. Không vẽ ID trong JSON như FK. Xem [từ điển thay đổi](04-schema-gap-analysis.md).
