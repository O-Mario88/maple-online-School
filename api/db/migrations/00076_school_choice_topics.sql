-- +goose Up
-- Topics of the school's choice (docs/curriculum-ncdc.md, NR10). Some syllabuses leave part of a class's year to the
-- school: Physical Education S3 teaches two of six games each term it lists them, Agriculture S2 one of two crop
-- topics. Each option is a topic of its own; the group it belongs to, the group's name and how many of its topics a
-- school picks are kept on every option. A subtopic a school picks one of (Agriculture S2's poultry, fish, rabbits
-- or goats) is optional. Recording which a school picked is not part of this.
ALTER TABLE curriculum_topic
    ADD COLUMN choice_group text CHECK (char_length(choice_group) <= 64),
    ADD COLUMN choice_name  text CHECK (char_length(choice_name) <= 255),
    ADD COLUMN choice_pick  smallint CHECK (choice_pick BETWEEN 1 AND 20),
    ADD CONSTRAINT curriculum_topic_choice_whole
        CHECK ((choice_group IS NULL) = (choice_name IS NULL) AND (choice_group IS NULL) = (choice_pick IS NULL));

ALTER TABLE curriculum_subtopic ADD COLUMN optional boolean NOT NULL DEFAULT false;

-- +goose Down
ALTER TABLE curriculum_subtopic DROP COLUMN optional;
ALTER TABLE curriculum_topic DROP CONSTRAINT curriculum_topic_choice_whole,
    DROP COLUMN choice_pick, DROP COLUMN choice_name, DROP COLUMN choice_group;
