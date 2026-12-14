# School admin › Library on the Go API (plan, 14 Dec 2026)

The approved design is `LibraryDesk` and `LibraryPhone` in `mobile/src/features/school/admin/LibraryViews.tsx`, with
the sample in `mobile/src/mock/school-admin.ts` (`library`). Real builds currently send `/admin/library` to the
learners' library (`/learn/library`), which is a different page. This plan says what each part of the design saves,
what the API needs, and what Edwin needs to decide.

## What the design shows

- **School Library tab:**
  - Six counts: Total Resources, Textbooks, Past Papers, Lesson Plans, Schemes of Work, Department Resources.
  - Eight folders.
  - Recent Resources, each with a download button and an options menu (move, rename, share, delete).
  - Upload Resource and Choose Files.
  - Storage used out of the school's allowance.
  - Five ways to share: all teachers, a department, specific teachers, classes (read-only) and parents (read-only).
- **Maple Public Library tab:** Maple's free resources. A school leader can recommend each one to a class.
- **Other Schools tab:** resources other Maple schools hold. The school can ask to use one.
- **Access Requests tab:** requests both ways. A Maple admin forwards each one and stays in the conversation. The
  owning school approves with an end date (view-only for learners) or declines.

## What Maple already has

- School resources are library items (`resources_contentitem`) with `owner_institution_id` and
  `visibility_scope = 'institution'`. Their files are in `library_files`, as the teacher Resource Library keeps them.
- `internal/teacherlibrary` already does folders, uploads, downloads, sharing with colleagues, storage and the trash
  for a teacher's own files. The school library reuses its storage and file handling rather than copying it.
- The plan versions carry each school's storage allowance (`school_plan_versions`).

## Phases

- **L1, the school's own library.**
  - The API: the page (counts by kind, folders, recent resources, storage), upload with a kind and a folder, download,
    and the options menu (move, rename, delete to the trash).
  - Sharing with all teachers, a department, specific teachers, classes (read-only) and parents (read-only), recorded
    on the item.
  - Only leaders and the librarian may change the school library; every teacher may read and download what is shared
    with them.
  - Built (14 Dec 2026): `internal/schoollibrary`, migration 00240, under `/api/v1/schools/{school}/library/`.
    - The page gives counts by kind with figures brought forward, folders, the resources matching the filters (kind,
      level, subject, department, search; newest, A to Z or most downloaded), storage, and who the school may share
      with.
    - Uploads take PDF, Word (.docx), PowerPoint (.pptx), Excel (.xlsx), pictures and MP4 up to 100 MB, with an
      optional cover. Storage is the school's, as Subscription & Billing counts it, and a full school is refused.
    - Sharing with every teacher shows the file in their Resource Library under Shared with Me. A department share
      puts it in that department's folder, a teacher share is a Resource Library share, and a class share uses the
      library's class visibility. The learners' library shows only PDFs.
    - The school's files stay out of the uploader's own Resource Library: its My Resources, trash, storage and
      sharing.
    - Flags: the design offers DOC and PPT, but Maple keeps only .docx and .pptx, so older Word and PowerPoint files
      are refused with the reason. Sharing with a class's parents also reaches its learners, because the library
      lets a class's learners and their parents see the same items.
- **L2, Maple's public library.** List Maple's published global items. Recommend one to a class, so that class's
  learners see it in their library marked "Recommended by your school".
  - Built (14 Dec 2026): `GET …/library/public/` lists Maple's published resources for every school (featured, then
    newest; no teachers' guides) with the classes each is recommended to. `PUT …/library/public/{id}/recommendations/`
    sets those classes (migration 00241). Their learners get it in their library's assigned reading, noted
    "Recommended by your school", and lose it when the class is taken off. A learner who joins the class later does not
    get it until the school recommends it again, as with a teacher's class share.
- **L3, other schools and access requests.**
  - Built (14 Dec 2026), on Edwin's answers below: `GET …/library/network/` lists the resources every other Maple
    school holds at this school's levels, textbooks included (a primary school sees primary resources, a secondary
    school lower and upper secondary ones, a school at every level all of them; a resource for no particular level is
    open to all), with the school that holds each.
  - `POST …/library/network/{id}/access/` (Request Access) is approved when it is made, because every library is open
    to schools at its level; Maple's answer in the conversation says so (migration 00242). The resource then reaches
    the school's classes at its level (their learners' library, as a class share does) and those classes' teachers
    (Shared with Me in their Resource Library). Asking again gives the same request.
  - `GET …/library/requests/` lists the requests the school made and received, with their conversations, and
    `POST …/library/requests/{id}/messages/` adds the school's reply; both schools see the whole conversation.
  - Flags: nothing is ever "With Maple Admin" or "Awaiting your reply", so the design's Approve and Decline never
    show; the sample's requests are stored approved, with the asking school's first message and Maple's approval (the
    sample's licence-terms, end-date and view-only messages no longer apply, so they are left out); a class or teacher
    added after the request doesn't get the resource until it is asked for again; the classes' teachers are their
    class teachers; the four sample schools are made if Maple doesn't have them, and Maple's admin is their resources'
    uploader.
- **L4, the page and the seed.**
  - The live page draws the design on L1 to L3, and the redirect to `/learn/library` goes.
  - The seed gives Kampala Hill School the sample's resources, folders, storage, recommendations and the three
    requests.
  - The design's counts (1,842 resources and so on) are far more than the eight sample files. The seed stores the
    rest as figures brought forward, as other pages do.
  - Parity at phone, tablet and desktop widths, and end to end against the API.
  - Built (14 Dec 2026): `/admin/library` is the design (LiveSchoolLibrary) on L1 and L2, in its own frame; the
    redirect is gone. `npm run db:design` gives Kampala Hill School the sample's eight resources, eight folders, three
    departments and Maple's four public resources, and brings the sample's counts forward. The list also takes
    `folder`, which opens a folder and the folders inside it. Other Schools and Access Requests show empty until L3.
    The sample's storage card and its Shared With departments contradict other samples; see the design registry's row.

## Edwin's answers (14 Dec 2026)

1. "Make all the resources available to all schools including textbooks since Maple will only upload textbooks after
   reaching agreement with the book publishers or other materials".
2. "library should be universally available to schools based on their levels and available to learners based on their
   classes and teachers should only have access to books based on the levels and the classes they teach."

## The choices as they were put

1. **What a school may offer other schools.** Many textbooks belong to publishers, so passing them between schools
   could break copyright.
   - Recommended: a school offers only material it made itself (past papers it set, lesson plans, schemes of work,
     question banks, its own videos), one item at a time, with "Offer to other Maple schools". Textbooks are never
     offered. An approved request lets the other school's learners view the item, not download it, until the end
     date.
   - The other way is to let a school offer anything it confirms it has the rights to.
2. **Who at Maple forwards requests.** Recommended: a "Library requests" list in Command, next to the Trust queue,
   where Maple's team forwards each request and joins the conversation.
