# The two learning journeys, run from start to finish on 25 December 2026

Section 10 of the audit brief describes two journeys. `journeys/first.py` and `journeys/second.py` walk them through
the real Go API and the Python analytics, signed in as the seeded people of Maple Pilot School, and check what each
person is sent after every step. `journeys/run.sh` starts both from a fresh copy of a seeded database, so they can be
run again after any change. The scripts call the API; they do not press the app's buttons.

Result: 29 of 29 expectations hold in the first and 28 of 28 in the second. A third script checks families: 22 of 22.

## First journey: the school club's notebooks

| Brief's step | What was checked |
| --- | --- |
| 1, 2 | Seeded, not run here: the lesson and the assignment are stored by `api/cmd/seed-design/notebooks.go`. |
| 3 | Sam, who has not handed in, is sent none of the answers. |
| 4 | Amina and Joel both have 12 of 20, with different feedback, levels and recommended study. Sam repeats Joel's mistake on a second task: the assistant's stand-in offers 8 of 10 for the wrong percentage, nothing is posted, the teacher rejects it with a reason and gives 1. |
| 5 | Joel finishes his exercise and Amina her reading. Neither level moves. Amina's "no data" reached her teacher, who answered on paper. |
| 6 | The fresh check: Amina shows the outcome she had missed, Joel does not. The teacher sees "improved" for her and "unchanged" for him, and only he keeps a next step on it. |
| 7 | The later card-printing task cannot be seen or opened before its day, carries no prompts and no key, and moves "shown in a new setting" from 0 to 2 of the outcomes due. |
| 8 | A choice between two quotations, revised when the quantity changes. Handing in twice with one key is one hand-in. |
| 9 | A corrected mark keeps the earlier judgement, set aside. Advice that rested on it goes, Joel is told, and the teacher's report stops pointing at the outcome. Amina's mother reads what her own child has mastered and nothing about another child or a suggestion. |

## Second journey: two Study Squads test an event budget

| Brief's step | What was checked |
| --- | --- |
| 1 | Maple's proposal states its rule and an alternative, enrols nobody and tells nobody. A learner who says no is not enrolled and gains no task or notice. A learner in neither squad sees no team, member or work. |
| 2 | Each learner answers the first question alone before the shared work opens, and nobody reads another's answer. |
| 3 | A question with its source, an answer, and a disagreement with a reason that the teacher settles. The other squad sees none of it. A message sent again after a lost connection is kept once. |
| Meetings | One squad meets in writing. The other's call is put in writing when it fails: one session, at least a day to answer, and the link is no longer given out. |
| 4 | Two members saving at once: the second is told, and nothing is replaced unseen. |
| 5 | Each member's own check is a different task on a different day, unseen until then. |
| 6 | The 20-mark fixture: 17, 12, 18 and Sam pending; with the group's mark corrected from 5 to 4, 16, 11, 17 and Sam pending. Maple offers no suggested marks for group work, so none can give everybody full marks. |
| 7 | Joel's own check afterwards leaves the group's result as it was. |
| 8 | Amina's mother is given the teacher's question to ask at home, and no other child's name, mark or message. The teacher sees 4 joined and 3 took part. |

## Families and their reports

`journeys/families.py` runs after the second journey, for the brief's checks F01 and F02. 22 of 22 expectations hold.

| Check | What was checked |
| --- | --- |
| F01, siblings | Every page a parent of two opens is about the child they chose. |
| F01, two guardians | Both read the same record of one child. |
| F01, other families | Another family's child, and a child whose link has ended, are refused or never named. |
| F01, roles | An account has one role, so a teacher who is a parent has a parent's account too. Being a child's parent opens no teacher's page about them, and the other way round. |
| F01, a guardian removed | The next page they open is refused, and so is the report card whose address they had. |
| F02, three reports | The week, month and term count the same new skills and the same marked work. |
| F02, a corrected card | The new edition replaces the old at the same address. The old one says it was replaced. Progress does not move. |
| F02, no guardian | A learner whose last guardian was removed goes on learning. |

## What the journeys found

- **The teacher's report opened on the wrong topic.** An outcome marked and missed did not count until its topic had a
  mastery score, so Amina's report opened on a topic nobody had touched, and her mother's month named nothing to help
  with. Both now start from the missed outcome.
- **Typed assignments were said to hold a photo.** The document Maple makes of typed work counted as a file the marking
  assistant could not read. The teacher was told to look at a photo that did not exist, a suggested zero was always taken
  out, and the learner's lines were sent twice. Only a photo, a sent file or a drawn graph counts now.

## What they do not prove

- Time was moved, not waited for: a follow-up's opening day was changed in the database. Whether learning lasts weeks
  later can only be seen with real learners.
- Marks were suggested by a stand-in that looks for the marking guide's figures. Claude itself has not been connected.
- No real Microsoft Teams meeting was held. Links, lobbies and removing someone from a call stay **Blocked**.
- One subject, one school and Uganda only. A Mathematics pathway that works says nothing about another subject.
- The iPhone and Android apps were not used for these runs.
