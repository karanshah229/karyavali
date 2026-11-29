# Kamdhenu Handoff — UI/UX Redesign & Multi-User Expansion

I am attaching the **current screens of my mobile app, Kamdhenu Handoff**.

Your job is to redesign and extend the existing UI/UX based on the product architecture described below.

## IMPORTANT: Start from the existing app

First, carefully study all the attached screens.

Do **not** immediately invent a completely new design system.

The existing screens represent the current visual identity of the product. Preserve the parts that already work well — including the overall visual language, typography direction, spacing philosophy, component style, interaction patterns, and personality.

Then evolve the design so that it feels like a **much more polished, mature, production-quality version of the same app**.

The goal is:

> **"Same product, dramatically better UX and visual refinement."**

Avoid generic SaaS dashboards, generic AI-app aesthetics, excessive gradients, unnecessary glassmorphism, or designs that look unrelated to the existing application.

---

# 1. Product Context

Kamdhenu Handoff is a task-management and task-execution application.

The current app is primarily local-first and supports creating tasks and sharing them externally.

The next version transforms it into a:

**bidirectional, multi-user, collaborative task execution platform**

while retaining the speed and simplicity of a local-first mobile application.

Users should be able to:

* Create tasks
* Assign tasks to other people
* Have multiple assignees on one task
* See task progress
* Comment/update tasks
* Organize tasks into lists
* Share lists
* Set reminders
* Configure recurring tasks
* Create subtasks
* Establish task dependencies/blockers
* Manage permissions for collaborators

The UI should make these capabilities feel **simple**, not enterprise-heavy.

---

# 2. Core UX Principle

The application should feel:

* Fast
* Extremely clear
* Mobile-first
* Practical
* Familiar
* Low cognitive load
* Highly scannable
* Collaborative without feeling like project-management software
* Powerful underneath, but simple on the surface

Do not expose the underlying database/architecture to users.

Complex functionality should progressively reveal itself only when needed.

For example:

A normal task should remain extremely simple.

Advanced controls such as:

* permissions
* dependencies
* recurring schedules
* multiple assignees
* task relationships

should appear through secondary actions, sheets, menus, or progressive disclosure.

---

# 3. Identity & Onboarding

Design the complete authentication/onboarding experience:

### Login

Phone number → OTP verification → profile setup.

The identity system is based on real-world mobile phone numbers.

Design:

1. Phone number screen
2. OTP verification screen
3. Name setup
4. Optional avatar setup
5. Completion/welcome state

Keep this flow extremely fast and frictionless.

---

# 4. Contacts & Assignees

Contacts are central to the application.

The application supports two types of users:

### Active User

A person who has registered with Handoff.

Display:

* Name
* Avatar where available
* Normal contact representation

### Dormant User

A phone number exists because another user assigned a task to that contact, but that person has not registered yet.

Dormant users must be visually distinguishable.

For example:

**Dad**
`Not on Handoff yet`

or

**Plumber Rajesh**
`Not on Handoff yet`

The exact visual treatment should be subtle but immediately understandable.

Do NOT make dormant contacts feel like an error.

They are legitimate recipients who simply haven't joined yet.

---

# 5. WhatsApp-Style Contact Naming

Contact naming should feel familiar to users.

If a person exists in my address book:

Show my local contact name.

Example:

**Dad**

If the person is not in my contacts but is an active Handoff user:

Show their profile name.

Example:

**Ramesh Shah**

If they are not in my contacts and are dormant:

Show a masked phone number.

Example:

**+91 98765-XXXXX**

Design the UI so that users never have to think about why a particular name is being shown.

---

# 6. Task Creation

Redesign the task creation experience around speed.

A user should be able to create a simple task with minimal interaction:

**Task title → optional details → assign → due date → create**

Do not force users through a large form.

Advanced options should be expandable.

Potential advanced controls:

* Multiple assignees
* Priority / important
* Due date
* Reminder
* Repeat
* List
* Relationships
* Permissions

Consider bottom sheets, expandable sections, contextual menus, or other mobile-native interaction patterns.

---

# 7. Task Detail Screen

The Task Detail screen is one of the most important screens in the application.

It should clearly communicate:

### Primary information

* Task title
* Current status
* Assignee(s)
* Due date
* Important state

### Secondary information

* Notes
* Activity/comments
* Reminders
* Repeat schedule
* Parent task
* Child tasks
* Dependencies
* Related tasks

The hierarchy must be extremely clear.

A user should be able to understand the state of a task within a few seconds.

---

# 8. Multi-Assignee Tasks

A task can have one or multiple assignees.

Design a polished assignee section that works for:

* 1 person
* 2–3 people
* Many people

Avoid simply dumping a list of names onto the screen.

Use appropriate combinations of:

* avatars
* names
* compact chips
* expandable lists
* status indicators

There are two completion modes:

### Shared completion

Any assignee completing the task completes it for everyone.

### All-assignees-required

Each assignee has their own completion state.

The UI must make this distinction obvious.

For example:

**Prepare office equipment**

☑ Karan
☐ Rajesh
☑ Amit

**2 of 3 completed**

Do not make this unnecessarily complicated.

---

# 9. Assignee Permissions

The task creator can configure granular permissions for each assignee.

Available permissions:

* Change status
* Comment
* Edit task details
* Delegate / create child tasks
* Reassign
* Delete/archive

Design an **Assignee & Permissions** bottom sheet or modal.

It should feel understandable to a normal user rather than an administrator.

Use plain-language labels.

For example:

**Can change status**
Let them mark this task as done.

instead of exposing technical permission names.

The default experience should remain simple, while advanced users can configure everything.

---

# 10. Task Relationships

Tasks can have relationships:

* Subtask / child task
* Blocked by
* Related to
* Duplicate
* Clone
* Caused by

The most important relationships from a UX perspective are:

### Subtasks

Show a clear hierarchy.

Example:

**Set up new office**

↳ Buy router
↳ Configure network
↳ Install printer
↳ Test Wi-Fi

Users should be able to drill into child tasks.

### Blockers

Blocked tasks need an obvious but tasteful visual indicator.

Example:

**Blocked**

> Cannot complete this task until
> **"Configure network"** is completed.

A blocked task must not appear as normally completable.

Do not rely solely on color to communicate this.

---

# 11. Lists

Lists organize groups of tasks.

A list can be:

* Personal
* Shared with other users

Design the list experience so users can quickly understand:

* List name
* Task count
* Progress
* Members
* Ownership
* Shared/private state

A shared list grants members access to tasks inside that list.

However, users should still be able to organize assigned tasks privately without modifying the owner's list structure.

This distinction should be reflected in the UX without making the interface complicated.

---

# 12. Assigned-to-Me Experience

Create a strong **Assigned to Me** experience.

This should become one of the primary destinations in the app.

The user should immediately understand:

* What needs to be done
* What's overdue
* What's due today
* What's in progress
* What's blocked
* What's completed

Prioritize actionability over analytics.

Avoid turning it into a dashboard full of charts.

---

# 13. Reminders

Design a simple but powerful reminder configuration UI.

Users should be able to configure:

* Date
* Time
* One-time reminder
* Repeating reminder
* Destination

Destinations:

**In-App**

or

**WhatsApp**

Example:

**Remind Rajesh**

Tomorrow · 10:00 AM

○ Once
○ Every day
○ Every 2 hours until acknowledged

The reminder UI should feel familiar, similar to calendar/reminder applications.

---

# 14. Recurring Tasks

Recurring tasks follow familiar calendar patterns.

Support:

* Daily
* Weekly
* Weekdays
* Monthly
* Custom

Design a recurrence selector that is easy to understand.

Avoid showing technical recurrence-rule terminology.

Example:

**Repeat**

Every week

**On**
☐ M ☐ T ☑ W ☐ T ☐ F ☐ S ☐ S

or provide an appropriate natural-language representation.

---

# 15. Contact Phone Number Changes

Design a confirmation modal for when a user changes a contact's phone number.

The message should communicate:

> You changed the phone number for [Contact Name]. What would you like to do with past tasks?

Options:

### Reassign all tasks

Move open and historical tasks created by me to the new number.

### Keep as is

Preserve previous task history under the old number. Future tasks use the new number.

This is a potentially destructive/important action, so the UX should be clear and reassuring.

---

# 16. Offline-First UX

The application remains local-first.

Users should not have to wait for the network for normal interactions.

The UI should therefore support subtle synchronization states.

For example:

* Saved locally
* Syncing
* Synced
* Offline
* Sync failed

Do not constantly display technical sync information.

Only surface it when relevant.

Optimistic interactions should feel instantaneous.

---

# 17. Navigation

Review the attached existing navigation and determine whether it remains appropriate for the expanded product.

Design the navigation around the user's most frequent actions.

Potential primary destinations could include:

* Home / Inbox
* Assigned to Me
* Lists
* Tasks
* Contacts
* Profile / Settings

But **do not blindly use this structure**.

Infer the best information architecture from the existing application and the product requirements.

The final navigation should feel natural on mobile.

---

# 18. Empty States

Design thoughtful empty states.

Examples:

* No tasks
* No assigned tasks
* No shared lists
* No reminders
* No subtasks
* No collaborators

Empty states should explain what the user can do next.

Avoid generic:

> "Nothing here."

Instead provide contextual guidance and an obvious action.

---

# 19. Loading / Error / Offline States

Design states for:

* Loading
* Offline
* Syncing
* Sync failure
* Permission denied
* Blocked task
* Invalid action
* Deleted task
* Dormant contact

These should use the same visual language as the main application.

---

# 20. Visual Design Direction

The final design should feel like a **high-quality modern mobile productivity application**.

Prioritize:

* Excellent typography
* Strong information hierarchy
* Consistent spacing
* Thoughtful component density
* Excellent touch targets
* Clear status indicators
* Subtle visual feedback
* Refined icons
* Polished bottom sheets
* Elegant modal dialogs
* Excellent empty states
* Accessibility
* Dark/light theme consistency if the existing app supports both

Avoid:

* Excessive decoration
* Huge cards everywhere
* Excessive rounded containers
* Random gradients
* Generic AI visual language
* Overuse of shadows
* Excessive colors
* Desktop-style interfaces squeezed onto mobile
* Information overload

---

# 21. Accessibility

The UI must remain accessible.

Pay particular attention to:

* Contrast
* Touch target sizes
* Text scaling
* Screen-reader labels
* Focus order
* Status communication that does not depend solely on color
* Clear interactive states

---

# 22. Design Deliverables

Using the attached current screens as the starting point, produce a cohesive redesigned system covering at minimum:

1. Login
2. OTP
3. Profile onboarding
4. Main/home screen
5. Assigned-to-me
6. Lists
7. Task list
8. Task creation
9. Task detail
10. Multi-assignee selection
11. Assignee permissions
12. Reminder configuration
13. Repeat/recurrence configuration
14. Subtasks
15. Blocked-task state
16. Contact picker
17. Dormant contact state
18. Contact phone-number-change modal
19. Shared-list/member management
20. Empty states
21. Offline/sync states
22. Important error/confirmation states

---

# 23. Most Important Instruction

Do not treat this as an opportunity to simply make the existing screens "prettier."

Think like a **senior product designer redesigning the interaction model of a real production application**.

Before changing individual screens:

1. Understand the existing UI.
2. Identify its existing design language.
3. Identify UX problems.
4. Map the new multi-user capabilities onto the existing product.
5. Simplify complex workflows.
6. Establish consistent patterns.
7. Then redesign the screens.

The result should look like the **next major version of Kamdhenu Handoff**, not like a completely different application.

Every new screen should feel as though it belongs to the same product.

## Source of Truth

The attached architecture/design specification defines the underlying product behavior, including:

* Active and dormant users
* Contact aliases
* Multi-assignee tasks
* Completion policies
* Granular permissions
* Task relationships
* Shared lists
* Reminders
* Recurring tasks
* Offline-first behavior
* Login/onboarding requirements