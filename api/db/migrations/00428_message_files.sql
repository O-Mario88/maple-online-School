-- +goose Up
-- A file sent with a message between a family and a teacher (acceptance audit, A102): a PDF or a picture the writer
-- uploaded. Before, the page attached a made-up name and the server dropped it. One file goes with one message.
CREATE TABLE msg_message_files (
    message_id bigint PRIMARY KEY REFERENCES msg_messages(id) ON DELETE CASCADE,
    media_id   uuid   NOT NULL REFERENCES media_files(id),
    name       text   NOT NULL CHECK (length(name) BETWEEN 1 AND 200)
);
CREATE INDEX msg_message_files_media ON msg_message_files (media_id);

-- +goose Down
DROP TABLE msg_message_files;
