// IDs are part of shared links. Keep them stable when revising or reordering questions.
type Answer = { id: string; question: string; answer: string; target?: string; keywords?: string };
const topic = (category: string, items: Answer[]) => items.map(item => ({ ...item, category }));

export const faqs = [
  ...topic('Getting started', [
    {
      id: 'create-course', question: 'How do I create my first course?', target: 'start',
      answer: 'On **Home**, enter a topic and select **Set up course**. A specific goal like “Build a monthly budget in a spreadsheet” gives the tutor more direction than “spreadsheets”.\n\nChoose your level, language and pace. Review the outline settings, then select **Create my course**.',
    },
    {
      id: 'upload-material', question: 'Can I build a course from a PDF, Word file or my notes?', target: 'start', keywords: 'upload textbook syllabus docx markdown paste import',
      answer: 'In course setup, select **Upload a file** for a PDF, Word document (.docx), plain text or Markdown file up to **100 MB**. For class notes, select **Paste text**, enter at least **200 characters** and choose **Use this text**.',
    },
    {
      id: 'scanned-pdf', question: 'Why is my scanned PDF slow or hard to read?', target: 'start', keywords: 'ocr scan upload stuck wrong language',
      answer: 'Scanned pages need text recognition. You can complete the other setup steps while the file is being read. If the words look wrong, choose the correct **Language of the pages** and select **Read again**. For a long textbook, try uploading just the chapter you need.',
    },
    {
      id: 'import-url', question: 'Why won’t my YouTube video or web link import?', target: 'start', keywords: 'url captions transcript failed fetch',
      answer: 'Choose **From a URL**, paste the link and select **Fetch content**. YouTube videos need accessible captions. A page that requires a login may be unreadable to the server. If you have the transcript or article text, use **Paste text** instead.',
    },
    {
      id: 'skip-modules', question: 'Can I skip material I already know?', target: 'home', keywords: 'placement test assessment',
      answer: 'Open an unfinished course and select **More** → **Test out of modules**. The placement questions check what you know. Modules you pass are marked **Tested out** so you can move ahead.',
    },
  ]),
  ...topic('Lessons & practice', [
    {
      id: 'locked-module', question: 'Why is the next module locked?', target: 'home', keywords: 'unlock quiz pass mark grade score retake',
      answer: 'Finish the lessons in the current module, then take its quiz. A score of **70% or higher** unlocks the next module. If you fall short, review the explanations and try again. Imported SCORM courses have their own completion rules.',
    },
    {
      id: 'tutor', question: 'How do I get hints or practice a mock interview?', target: 'tutor', keywords: 'ask ai grill me',
      answer: 'Open **Ask the tutor** during a lesson and describe where you got stuck. Try “Give me one hint and let me try again.” Switch to **Mock interview** to practice answering follow-up questions out loud or in writing.',
    },
    {
      id: 'reviews', question: 'What’s the difference between Review and Weak spots?', target: 'review', keywords: 'flashcards spaced repetition missed questions',
      answer: '**Review** brings back questions and flashcards when they are due. **Weak spots** lets you practice missed questions right away. Start with Review for your daily session or open Weak spots to prepare for a quiz retry.',
    },
    {
      id: 'memory-map', question: 'How do I find concepts I’m starting to forget?', target: 'knowledgeMap', keywords: 'knowledge map memory strength fading',
      answer: 'Open **Knowledge Map** and look for concepts marked **Fading soon** or **Weak spot**. Select a concept to revisit its lesson. Use **By course** to compare your progress across subjects.',
    },
    {
      id: 'notes', question: 'Can I turn my notes into flashcards?', target: 'notes', keywords: 'markdown notebook export',
      answer: 'Open **Notes** and select a note. Use the flashcard action to turn a key idea into a question and answer. Keep each card focused on one fact so you can tell whether you remembered it during Review.',
    },
    {
      id: 'projects', question: 'Where do I find projects and feedback?', target: 'projects', keywords: 'hands on assignment submission graded',
      answer: 'Open a module’s project to read the task and submit your work for feedback. Use **Projects** in the sidebar to revisit work from different courses and check the feedback before your next attempt.',
    },
    {
      id: 'study-goal', question: 'What counts toward my daily study goal?', target: 'settings', keywords: 'streak heatmap activity target',
      answer: 'Finishing lessons, taking quizzes and completing reviews count toward your goal. Under **Settings** → **General & Reading**, adjust **Daily study goal** from 1 to 10 activities per day. The heatmap on Home shows your study days.',
    },
  ]),
  ...topic('SCORM courses', [
    {
      id: 'find-scorm', question: 'Where are my assigned SCORM courses?', target: 'scormCourses', keywords: 'missing class cohort training 1.2 2004',
      answer: 'Open **SCORM Courses** in the sidebar. It appears when your site has at least one package. Choose **Open assignments** to see unfinished class work or search by course or cohort name. If a course is missing, clear the filters and ask your admin to check your class membership.',
    },
    {
      id: 'scorm-deadlines', question: 'Why is an overdue course also listed under Due soon?', target: 'scormCourses', keywords: 'deadline due date count',
      answer: '**Due soon** includes unfinished assignments due in the next seven days and anything already overdue. Choose **Overdue** for missed deadlines only. The completion ring covers the full library, including unassigned courses.',
    },
    {
      id: 'resume-scorm', question: 'How do I save and resume a SCORM course?', target: 'scormCourses', keywords: 'autosave bookmark continue progress last saved',
      answer: 'The player saves changed progress every **15 seconds**, when you switch tabs and when the course requests a save. Use **Exit & Save** before leaving.\n\nNext time, sort by **Last saved** and choose **Resume**. The course controls which bookmark it sends and where playback restarts.',
    },
    {
      id: 'scorm-save-error', question: 'What if my SCORM progress won’t save?', target: 'helpDesk', keywords: 'save failed not saving lost unsaved error retry offline',
      answer: '**Keep the player open.** Check your connection, select **Retry save** and wait for **Saved**. If the error persists, tell the Help desk the course title and exact message.\n\nIf the message says the saved data is too large, the course may exceed the 64 KiB limit. Your last successful save remains available. **Exit without saving** discards pending changes.',
    },
    {
      id: 'scorm-result', question: 'I finished a SCORM course. Why does it still say Incomplete?', target: 'scormCourses', keywords: 'not completed failed passed score review',
      answer: 'A score alone may not mark a course complete. Resume the course, check for a final quiz or **Finish** button inside the lesson, then use **Exit & Save**. A course that reports **Passed** or **Completed** moves to **Review**.',
    },
  ]),
  ...topic('Podcasts & audio', [
    {
      id: 'podcasts', question: 'How do I make a two-host podcast?', target: 'podcasts', keywords: 'audio overview studio debate rapid cram',
      answer: 'Open a module with written lessons and select **Podcast**. Choose **Deep Dive**, **Debate**, **Rapid Cram** or **ELI5 Story**. Find previous episodes in **Podcasts**. Select **Transcript** to follow along or jump to a line.',
    },
    {
      id: 'call-in', question: 'Can I interrupt the podcast to ask a question?', target: 'podcasts', keywords: 'call in microphone voice',
      answer: 'Type a question in **Interrupt & ask** or use **Call in with your voice** if available. The hosts pause to respond. If your microphone is unavailable, you can still ask by typing.',
    },
    {
      id: 'audio-download', question: 'Why is the Download audio button missing?', target: 'podcasts', keywords: 'podcast offline kokoro export',
      answer: '**Download audio** appears when the podcast player has server voices available. If you can listen but cannot download, your device may be using browser speech. Ask your admin to check the speech service.',
    },
    {
      id: 'read-aloud', question: 'Can I listen to lessons and change the voices?', target: 'settings', keywords: 'read aloud speed speech tts kokoro',
      answer: 'Open a lesson and choose **Listen**. Under **Settings** → **Audio & Alerts**, adjust playback speed and choose voices for lessons and podcast hosts. Available voices depend on your server and device.',
    },
  ]),
  ...topic('Sharing & records', [
    {
      id: 'share-course', question: 'How do I share a course or stop new copies?', target: 'home', keywords: 'revoke link forum share plan gallery',
      answer: 'On a course you own, open **Share link** → **Create & copy share link**. Anyone with the link can preview the course and make their own copy. In **Share a plan**, choosing **Course and lessons** also turns on the link. Choose **Topic only** to recommend a topic without changing the link.\n\nTo stop new copies, open **Shared link** → **Revoke**. Existing copies remain with their owners.',
    },
    {
      id: 'invitations', question: 'Where can I accept a course invitation?', target: 'invitations', keywords: 'invite collaborate decline',
      answer: 'Open **Invitations** from the notification bell. Check who invited you and the course title, then accept or decline. If an invitation is missing, confirm that you signed in to the account the sender invited.',
    },
    {
      id: 'transcripts', question: 'Which name appears on my certificate or transcript?', target: 'profile', keywords: 'username full name credentials',
      answer: 'Your **Username** is your display name in the forum and chat. Your **Full name** appears on certificates and official transcripts. Check both in **Profile** before issuing a transcript under **Credentials & transcripts**.',
    },
    {
      id: 'portfolio', question: 'How do I publish or hide my portfolio?', target: 'profile', keywords: 'public privacy projects certificates unpublish',
      answer: 'Open **Profile** → **Public Portfolio**. Review your headline and bio, choose which certificates and projects to show, then publish and copy the link. Use **Unpublish** to take the public page down.',
    },
    {
      id: 'backup', question: 'How do I back up my work or export one course?', target: 'settings', keywords: 'backup restore import json download data',
      answer: 'For one course, open **More** → **Export course**. Use **Import course** on Home to load the JSON file.\n\nFor a personal backup, go to **Settings** → **Courses & Data** → **Backup & restore**. Use **Export backup** and keep the file somewhere private. Choose **Import backup** to restore it.',
    },
  ]),
  ...topic('App & account', [
    {
      id: 'install-app', question: 'Where is the Install app button?', keywords: 'missing disappeared pwa add home screen mobile desktop install',
      answer: 'The signed-in top bar shows **Install app** when your browser offers an installation prompt. If the button is missing, check whether the app is already installed. You can also look for **Install** or **Add to Home Screen** in your browser menu or share sheet.',
    },
    {
      id: 'offline', question: 'What can I study offline?', keywords: 'internet connection cache pwa',
      answer: 'While connected, open the lessons and notes you want to revisit. Some recently opened material may remain available on this device in **Offline mode**. Check it before you leave. Reconnect to create lessons, ask the tutor or save SCORM progress.',
    },
    {
      id: 'password', question: 'How do I change or reset my password?', target: 'profile', keywords: 'forgot password locked out login sign in',
      answer: 'If you know your current password, open **Profile** → **Account & Avatar**, enter a new password and complete the confirmation fields. If you forgot it, ask your site admin for a password reset link. The link expires after 24 hours.',
    },
    {
      id: 'appearance', question: 'How can I change the theme, colors or text size?', target: 'settings', keywords: 'dark light mixed colour accessibility contrast font',
      answer: 'Select the appearance icon in the top bar or open **Settings** → **General & Reading** → **Change appearance**. Choose Light, Dark or Mixed and one of ten accents. Mixed keeps a dark header and sidebar around a light page. Reading options are in the same settings tab.',
    },
    {
      id: 'reminders', question: 'How do I set a daily reminder?', target: 'reminders', keywords: 'notifications push alerts',
      answer: 'Go to **Settings** → **Audio & Alerts** → **Daily study reminders**. Enable reminders, choose your time and allow notifications when prompted. If nothing arrives, check notification permissions for this site on the device you use.',
    },
    {
      id: 'support', question: 'How do I report a bug or request a feature?', target: 'helpDesk', keywords: 'support ticket broken idea contact help desk',
      answer: 'In **Help & resources** → **Help desk**, choose the type of report. Include the page, what you tried, what you expected and any error message. Leave out passwords, API keys and private course material. Select **Send report** and follow replies in the same thread.',
    },
  ]),
  ...topic('Administration', [
    {
      id: 'ai-provider', question: 'Where does an admin configure AI providers?', target: 'admin', keywords: 'api key cloud local models',
      answer: 'Admins can open **Admin** → **AI & System** to configure Claude, OpenAI, Gemini, Ollama or a compatible endpoint. Check **System health** if course generation stops. Learners can see the current models in **Settings** → **General & Reading**.',
    },
    {
      id: 'upload-scorm', question: 'How does an admin upload and assign SCORM training?', target: 'admin', keywords: 'zip package import lms gradebook',
      answer: 'Open **Admin** → **Gradebook & LMS** → **SCORM 1.2 / 2004** and upload the ZIP package. Uploaded courses appear in the shared library. Use **Cohorts** to assign a course to a class and set a due date. Assignments do not restrict who can see the package.',
    },
    {
      id: 'app-updates', question: 'How do I check for an app update?', target: 'admin', keywords: 'github self hosting upgrade version',
      answer: 'Admins can open **Admin** → **AI & System** → **App updates** and select **Check for updates**. If **Update now** is available, schedule the restart when learners can pause. Otherwise follow the server update instructions shown there.',
    },
  ]),
];
