"""Second journey (a Study Squad tests a school event budget): the teacher sets the group project and forms the group."""
from call import call
import json
desc = {"further_practice": "Not shown.", "developing": "Partly shown.", "demonstrating": "Shown clearly."}
body = {"kind": "project", "school_id": 11, "title": "The event programme: which supplier?", "framing": "Project Work",
  "class_level_id": 11, "subject_id": 2, "term_id": 3,
  "scenario": "The school will print programme cards for an event and has two quotations. Supplier A charges UGX 20,000 to set up plus UGX 500 a card. Supplier B charges UGX 750 a card and nothing to set up.",
  "expected_output": "A comparison at 60 and at 120 cards, the assumptions, a recommendation and a short report.",
  "teacher_notes": "KEY: at 60 cards A costs 50,000 and B 45,000; at 120 A costs 80,000 and B 90,000; both cost 60,000 at 80 cards.",
  "topic_ids": [13], "competency_ids": [64, 65],
  "rubric": {"title": "Event budget (audit fixture, 20 marks)", "objective": "Compares two quotations with a fixed fee and defends a choice alone.",
    "criteria": [
      {"name": "Team solution", "competency_id": None, "evidence": "The team's report", "descriptors": desc, "max_marks": 6},
      {"name": "Own contribution", "competency_id": None, "evidence": "Journal and contribution", "descriptors": desc, "max_marks": 4},
      {"name": "Own reasoning", "competency_id": 64, "evidence": "The member's own explanation", "descriptors": desc, "max_marks": 6},
      {"name": "Independent application", "competency_id": 65, "evidence": "A new question answered alone", "descriptors": desc, "max_marks": 4}]},
  "project": {"driving_question": "Does the lower price per card always save money?", "type": "research", "grouping": "group", "group_size": 4,
    "objectives": ["Compare two quotations fairly", "Say at what quantity the choice changes"], "weeks": 2,
    "reflection_prompt": "What did you believe before the discussion, and what changed your mind?", "proposal_required": False,
    "milestones": [{"title": "Compare at 60 and 120 cards", "description": "Each total, with working.", "evidence_kind": "data_calculations"}]},
  "publish": True}
st, a = call('teacher_math', 'POST', 'activities/', body)
print('create', st, a.get('id') if isinstance(a, dict) else a, (a.get('detail') if isinstance(a, dict) else ''))
if st in (200, 201):
    aid = a['id']
    open('journey2.json', 'w').write(json.dumps({"activity": aid, "criteria": [c['id'] for c in a['rubric']['criteria']], "milestone": a['project']['milestones'][0]['id']}))
    st, g = call('teacher_math', 'POST', 'activities/%d/groups/' % aid, {"name": "Suppliers", "members": [
        {"learner_id": 76, "responsibility": "Checks the unit calculations"}, {"learner_id": 77, "responsibility": "Checks the set-up cost"},
        {"learner_id": 78, "responsibility": "Tests a counterexample"}, {"learner_id": 79, "responsibility": "Records the decision"}]})
    print('group', st, json.dumps(g)[:500])
    # the same learners cannot be put in a second group of the same project
    st, g2 = call('teacher_math', 'POST', 'activities/%d/groups/' % aid, {"name": "Second", "members": [{"learner_id": 76, "responsibility": ""}]})
    print('same learner in a second group', st, g2)
    # another school's learner (112, Maple Pilot School)
    st, g3 = call('teacher_math', 'POST', 'activities/%d/groups/' % aid, {"name": "Outside", "members": [{"learner_id": 112, "responsibility": ""}]})
    print('another school learner', st, g3)
# a second team on the first audit's project 154, for the cross-team checks
st, gb = call('teacher_math', 'POST', 'activities/154/groups/', {"name": "Team B", "members": [{"learner_id": 78, "responsibility": "Figures"}, {"learner_id": 79, "responsibility": "Report"}]})
print('team B on 154', st, json.dumps(gb)[:300])
