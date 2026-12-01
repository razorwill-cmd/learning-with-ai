// The sample course every new account starts with: "Learn How to Learn". Written once, not by the AI, so it costs
// nothing and appears at once. Each lesson points at the part of the app that puts its idea into practice.
// It is copied into an account through the backup-import path (planService.addSampleCourse).

// Marks the sample course (the front end shows a "Sample" label for it). Never shown as text on its own.
export const SAMPLE_TOPIC = 'Learn how to learn (sample course)';

const WIKI = (page: string, title: string) => ({ title, url: `https://en.wikipedia.org/wiki/${page}` });
const say = (header: string, content: string, sources?: number[]) => ({ type: 'explanation', header, content: content.trim(), ...(sources ? { sources } : {}) });
const q = (question: string, options: string[], correctOptionIndex: number, explanation: string) => ({ question, options, correctOptionIndex, explanation });

export const SAMPLE_COURSE = {
  topic: SAMPLE_TOPIC,
  title: 'Learn How to Learn: The Science of Remembering What You Study',
  autoWrite: false,
  useSources: true,
  modules: [
    {
      title: 'How Memory Works',
      description: 'Why we forget, and the two habits that fight it best: testing yourself and spacing your practice.',
      lessons: [
        {
          title: 'Why We Forget',
          description: 'The forgetting curve, and why rereading feels productive but isn’t.',
          concepts: ['Forgetting curve', 'Illusion of fluency', 'Memory strength'],
          sources: [WIKI('Forgetting_curve', 'Forgetting curve'), WIKI('Hermann_Ebbinghaus', 'Hermann Ebbinghaus')],
          contentParts: [
            say('The forgetting curve', `
In the 1880s the German psychologist **Hermann Ebbinghaus** tried something nobody had done before: he measured his own forgetting. He memorised lists of meaningless syllables like *dax*, *bok* and *yat*, then tested himself after twenty minutes, an hour, a day, a week.

The pattern he found has held up ever since. Forgetting is **fast at first and slow later**. In his experiments a large share of a list was gone within the first hour, most of it within a day, and what was left after that faded only slowly. Plotted on a graph, it makes a steep slide that flattens out: the **forgetting curve**.

Real material, like a lesson that makes sense to you, fades more slowly than nonsense syllables. But the shape is the same: if you learn something once and never come back to it, much of it slips away within days.
`, [1, 2]),
            say('Why rereading tricks you', `
When you reread your notes, everything looks familiar. The words flow, you nod along, and it *feels* like learning. Psychologists call this the **illusion of fluency**: recognising something is much easier than recalling it.

The test that matters is the other one. In an exam, a conversation or a real project, nothing is in front of you. You have to pull the idea out of your own head, and familiarity doesn't help much with that.

So rereading gives you a warm feeling and a weak memory. The good news is that two simple habits do far better, and the next two lessons are about them.
`),
            say('What makes a memory last', `
Every time you successfully **recall** something, the memory gets stronger and the forgetting curve for it gets flatter. The next time, it fades more slowly. A memory you have pulled out of your head four or five times, with gaps in between, can last for years.

That gives you two levers:

- **Recall instead of rereading.** Make your brain produce the answer.
- **Come back at the right time.** Not five times in one evening, but spread out, just as you are starting to forget.

This app is built around both. The quiz at the end of each module makes you recall, and **Review** brings questions back at growing intervals.
`),
            say('Try it now', `
Before you go on, look away from the screen and answer from memory:

1. Who first measured the forgetting curve?
2. What does the curve look like, fast or slow at first?
3. Why does rereading feel better than it works?

If one of them was hard, good: that small struggle is exactly what makes it stick. Check your answers by scrolling up, then press **Finish and continue**.
`),
          ],
        },
        {
          title: 'Test Yourself, Don’t Reread',
          description: 'Retrieval practice: why answering questions beats studying the same page again.',
          concepts: ['Retrieval practice', 'Testing effect', 'Feedback'],
          sources: [WIKI('Testing_effect', 'Testing effect')],
          contentParts: [
            say('The testing effect', `
Here is one of the most reliable findings in the science of learning: **trying to remember something strengthens it more than studying it again**. It's called the **testing effect**, or retrieval practice.

In a well-known experiment (Roediger and Karpicke, 2006), students read short texts. Some reread them several times; others read them once and practised writing down what they could remember. Tested a few minutes later, the rereaders did better. Tested a week later, the students who had practised recalling remembered clearly more.

That's the trap of rereading in a nutshell: it wins today and loses next week.
`, [1]),
            say('Why recalling works', `
When you recall an idea, your brain has to find it and rebuild it. That effort is the point. It strengthens the paths to the memory, so the next search is easier. Rereading skips the search, so it skips the strengthening.

Recall also shows you **what you don't know yet**. A question you can't answer is a precise, cheap signal about where to look again, much better than the vague feeling that you "sort of get it".
`),
            say('How to use it', `
- **Close the book, then explain.** After a section, say or write the main idea in your own words before looking back.
- **Answer first, then check.** Even a wrong guess helps, as long as you find out the right answer soon after.
- **Keep it low-stakes.** The quiz is for learning, not for judging you. Getting things wrong in practice is how you get them right later.

In this app, every module ends with a **quiz** of ten questions. Each answer comes with an explanation, so a wrong answer still teaches you something. Pass it with 7 out of 10 and the next module opens.
`),
            say('Try it now', `
Without scrolling up, finish these sentences:

- The testing effect means that…
- Rereading feels effective because…

Then look back and see how close you were. You've just done retrieval practice.
`),
          ],
        },
        {
          title: 'Spacing Beats Cramming',
          description: 'Why the same study time works much better spread out, and how Review uses that.',
          concepts: ['Spacing effect', 'Spaced repetition', 'Desirable difficulty'],
          sources: [WIKI('Spacing_effect', 'Spacing effect'), WIKI('Spaced_repetition', 'Spaced repetition'), WIKI('Desirable_difficulty', 'Desirable difficulty')],
          contentParts: [
            say('The spacing effect', `
Imagine two students who each spend one hour on the same material. One does the whole hour the night before the test. The other does twenty minutes on three different days. On the test they may score about the same, but a month later the second student remembers far more.

This is the **spacing effect**: practice spread out over time beats the same practice crammed together. It was first noticed by Ebbinghaus himself, and it has been confirmed in hundreds of studies since.
`, [1]),
            say('Why spacing works', `
Researchers still debate exactly why spacing works, but one leading explanation goes like this. When you review something you have just seen, it's still fresh, so recalling it takes no effort and changes little. When you wait until it has **started to fade**, recalling it is harder, and that harder recall strengthens the memory much more.

Researchers call this a **desirable difficulty**: a little struggle during practice that pays off later. It feels less smooth than cramming, which is exactly why people don't do it on their own.
`, [3]),
            say('Spaced repetition', `
**Spaced repetition** turns the idea into a schedule. Each time you get a question right, the gap before you see it again grows: a day, then a few days, then a week, then longer. When you get one wrong, it comes back soon. Your effort goes to what you are about to forget, not to what you already know.

That is what **Review** in this app does. After you take a module quiz, its questions join your Review. Answer one correctly and it waits longer before coming back; miss one and it returns sooner. A few minutes a day keeps everything you've learned within reach.
`, [2]),
            say('Try it now', `
Write down one thing from the first lesson of this course, from memory. Notice that it's a little harder than it was then. That small effort, at the right moment, is spacing at work.

Next up is this module's **quiz**: the first chance to put both ideas into practice.
`),
          ],
        },
      ],
      quiz: [
        q('Who first measured the forgetting curve?', ['Hermann Ebbinghaus', 'Sigmund Freud', 'Jean Piaget', 'William James'], 0, 'Ebbinghaus tested his own memory of nonsense syllables in the 1880s and plotted how fast it faded.'),
        q('What shape does the forgetting curve have?', ['A steady loss, the same every day', 'Slow at first, then a sudden drop', 'Fast loss at first, then slower', 'No loss for a week, then a drop'], 2, 'Most forgetting happens soon after learning; what survives fades more slowly.'),
        q('Why does rereading feel more effective than it is?', ['It takes longer, so it feels like work', 'Familiar text feels known, but recognising isn’t recalling', 'It uses more parts of the brain at once', 'It is usually done too late to help'], 1, 'This is the illusion of fluency: recognising something is much easier than producing it from memory.'),
        q('What is the testing effect?', ['Tests make people anxious and slow them down', 'Tests measure memory but don’t change it', 'Only graded tests improve what you remember', 'Trying to recall something strengthens it more than restudying'], 3, 'Retrieval practice strengthens memory; it is a learning tool, not only a measurement.'),
        q('In the classic experiment, who remembered more a week later?', ['The students who reread the texts several times', 'Both groups remembered about the same', 'The students who practised recalling the texts', 'The students who highlighted the texts'], 2, 'Rereading did better a few minutes later, but recall practice won clearly a week later.'),
        q('You get a practice question wrong. What helps most?', ['Finding out the right answer soon after', 'Skipping it so the error doesn’t stick', 'Rereading the whole chapter straight away', 'Avoiding questions until you feel sure'], 0, 'A wrong answer followed by feedback still strengthens learning, and shows you exactly what to fix.'),
        q('What is the spacing effect?', ['Study works best in one long session', 'Leaving space between lines in your notes', 'Studying several subjects at the same time', 'Practice spread over time beats cramming it'], 3, 'Spread-out practice leads to much better long-term memory than the same amount crammed together.'),
        q('Why is reviewing something you have just seen not very useful?', ['The brain refuses to store repeats', 'It is too easy, so it changes little', 'It erases what you learned the first time', 'It takes much longer than a later review'], 1, 'Recall that takes no effort changes little; recall when the memory has started to fade strengthens it more.'),
        q('In spaced repetition, what happens after a correct answer?', ['It comes back the next day, every time', 'It is removed from practice for good', 'The gap before it comes back grows', 'It comes back sooner than before'], 2, 'Correct answers wait longer each time; missed ones come back sooner.'),
        q('A “desirable difficulty” is…', ['A small struggle in practice that improves learning', 'Any exam that feels hard while you take it', 'A topic you find dull but have to learn', 'A mistake you should try hard to avoid'], 0, 'Effortful recall and spacing feel harder in the moment but lead to stronger memories.'),
      ],
    },
    {
      title: 'Learning Smarter',
      description: 'Turn understanding into something you can explain and use, and make studying a habit that lasts.',
      lessons: [
        {
          title: 'Explain It Like You’re Teaching',
          description: 'Find the gaps in your understanding by explaining an idea simply.',
          concepts: ['Explaining to learn', 'Finding gaps', 'Plain language'],
          sources: [WIKI('Learning_by_teaching', 'Learning by teaching')],
          contentParts: [
            say('Understanding versus recognising', `
You can follow an explanation and still not understand it well enough to give it. The quickest way to find out is to try. Explaining forces you to put ideas in order, connect them, and fill in the steps you skipped while reading.

The physicist **Richard Feynman** was known for explaining hard ideas in plain language, and a popular study routine carries his name. Its idea: if you can't explain something simply, you don't understand it well enough yet.
`),
            say('The explain-it-simply routine', `
1. **Pick one idea** and write its name at the top of a page.
2. **Explain it as if to a curious 12-year-old.** Short sentences, everyday words, an example.
3. **Notice where you get stuck.** Those spots, where you reach for jargon or wave your hands, are your gaps.
4. **Go back to the source** for just those gaps, then explain again, simpler this time.

The places you stumble are the most useful part. They show you precisely what to learn next.
`),
            say('Teaching helps the teacher', `
Research on **learning by teaching** finds that explaining material to others helps the explainer learn it too. One study even found that simply expecting to teach made people organise what they learned better (Nestojko and colleagues, 2014).

You don't need a student. A friend, a rubber duck on your desk, or a blank page all work.
`, [1]),
            say('Try it with the tutor', `
This app has a tutor you can talk to at any time: press **Ask the tutor** at the top of the page. Two good ways to use it:

- *"I'm going to explain the spacing effect. Tell me what I got wrong or left out."*
- *"Ask me three questions about this lesson, one at a time, and check my answers."*

And if a lesson ever doesn't click, use **Explain differently** to get the same idea simpler, with an example, or through an analogy.
`),
          ],
        },
        {
          title: 'See Your Own Forgetting Curve',
          description: 'A tiny Python model of forgetting that you can run and change right here in the lesson.',
          concepts: ['Modelling memory', 'Exponential decay', 'Effect of review'],
          sources: [WIKI('Forgetting_curve', 'Forgetting curve')],
          contentParts: [
            say('A simple model', `
A common way to describe the forgetting curve is with one short formula:

**R = e^(−t / S)**

- **R** is how much you still remember, from 1 (all of it) down to 0.
- **t** is the time since you last studied, in days.
- **S** is the memory's **strength**. The bigger S is, the more slowly you forget.

It's a simplification (real memories are messier), but it captures the two ideas from the first module: forgetting is fast at first, and each successful review makes S bigger.
`, [1]),
            say('Run it', `
The code below runs in your browser: press **Run**. It prints how much of a lesson you would remember after 1, 3, 7 and 14 days with no review, and then how a few reviews change what you remember a week later.
`),
            { type: 'code', language: 'python', content: `import math

def remembered(days, strength):
    """The forgetting curve as a formula: R = e^(-t/S)."""
    return math.exp(-days / strength)

start = 2   # how strong the memory is after you first study it
gap = 7     # days from your last review to when you need it

# No review: the memory fades on its own.
for day in [1, 3, 7, 14]:
    print(f"Day {day:>2}: {remembered(day, start):.0%} remembered")

print()

# With review: each successful recall makes the memory about 2.5 times stronger.
strength = start
for review in range(1, 5):
    strength *= 2.5
    print(f"After review {review}: {remembered(gap, strength):.0%} still there {gap} days later")
` },
            say('What the numbers show', `
Without review, the model's memory drops below a quarter by day 3 and is almost gone by day 7. With each review, the same week-long gap costs less and less: after a few reviews, most of it is still there a week later.

**Try changing things** and run it again:

- Change \`2.5\` to \`1.5\`: reviews that strengthen less, like rereading instead of recalling.
- Change \`start = 2\` to \`start = 5\`: material you understood well the first time.
- Change \`gap = 7\` to \`gap = 30\`: what's left a month after your last review.

Experimenting like this is a great way to learn anything that can be modelled. The tutor can help you write more of these.
`),
          ],
        },
        {
          title: 'Make It a Habit',
          description: 'Small daily sessions, a fixed cue, and how streaks and reminders help you keep going.',
          concepts: ['Habit loop', 'Small daily sessions', 'Restarting after a break'],
          sources: [WIKI('Habit', 'Habit')],
          contentParts: [
            say('Little and often wins', `
Everything in this course points the same way: **short, regular sessions beat rare, long ones**. Spacing needs you to come back on different days; recall works best in small doses; and a ten-minute habit is far easier to keep than a two-hour plan.

A good target is ten to twenty minutes on most days: one lesson, or a few Review questions.
`),
            say('Build the habit loop', `
A popular way to describe habits, from Charles Duhigg's book *The Power of Habit*, is a loop: a **cue** that starts it, the **routine** itself, and a **reward** that makes you want to repeat it.

- **Cue:** tie studying to something you already do every day, like after morning coffee or on the train home.
- **Routine:** keep it small enough that you never have a reason to skip it.
- **Reward:** notice the progress. Finishing a lesson, a passed quiz, a streak going up.

The easier you make the start, the less you depend on willpower.
`, [1]),
            say('Streaks and reminders', `
Your **dashboard** shows your learning streak: the number of days in a row you've studied. It's a small reward that makes "just today" feel worth it.

If you like, turn on **browser reminders** in Settings, and the app will nudge you on days you haven't studied yet.

And when you miss a day, and everyone does, don't try to make up for it with a marathon. Just do today's ten minutes. The streak starts again; the knowledge you built is still there.
`),
            say('What comes next', `
This module ends with a **quiz**. Pass it, and you've finished the course: you'll earn a **certificate** you can share or save as a PDF, and the questions from both quizzes will keep coming back in Review at growing intervals.

Then it's your turn: go to the dashboard, type any topic you want to learn, and use everything from this course on it.
`),
          ],
        },
      ],
      quiz: [
        q('What does trying to explain an idea simply mostly reveal?', ['How quickly you can type it out', 'Whether the source you used is reliable', 'Which words sound the most impressive', 'The gaps in your own understanding'], 3, 'The spots where you get stuck or reach for jargon are the parts you don’t yet understand.'),
        q('After finding a gap while explaining, what should you do?', ['Move on and come back to it next week', 'Check the source for that gap, then explain again', 'Memorise the technical terms for that part', 'Start the whole topic over from the beginning'], 1, 'Target the gap, then explain again; each round gets clearer.'),
        q('What does research on learning by teaching suggest?', ['Explaining to others helps you learn it too', 'Teachers forget material faster than students', 'Only experts gain anything from teaching', 'Teaching takes time away from real study'], 0, 'Explaining material to others helps the explainer learn it as well.'),
        q('In the model R = e^(−t/S), what does a bigger S mean?', ['You forget faster', 'More days have passed', 'You forget more slowly', 'You studied less at first'], 2, 'S is memory strength: the larger it is, the flatter the curve.'),
        q('In the model, what does a successful review do?', ['Makes S smaller, so you forget faster', 'Makes S bigger, so the memory fades slower', 'Resets the time t back to a week', 'Leaves S exactly as it was before'], 1, 'Each successful recall strengthens the memory, which is modelled as a larger S.'),
        q('In the code, changing 2.5 to 1.5 models…', ['Reviews that make memories much stronger', 'Longer gaps between your reviews', 'Starting with a stronger first memory', 'Reviews that strengthen memory less'], 3, 'A smaller multiplier means each review adds less strength, like rereading instead of recalling.'),
        q('Which study plan fits this course best?', ['10 to 20 minutes on most days', 'One long session every weekend', 'Only in the days before a test', 'Two hours whenever you feel motivated'], 0, 'Short, regular sessions suit spacing and recall, and are easier to keep up.'),
        q('In the habit loop, what makes a good cue?', ['Waiting until you feel motivated', 'Writing a long to-do list first', 'Something you already do every day', 'Only studying on free afternoons'], 2, 'Anchoring the habit to an existing daily routine makes starting automatic.'),
        q('You missed three days. What does the course suggest?', ['A three-day marathon to catch up', 'Starting the whole course again', 'Waiting until next week to restart', 'Just doing today’s short session'], 3, 'Restart small; the knowledge you built is still there, and the habit matters more than catching up.'),
        q('What happens to the questions from a quiz you take?', ['They are deleted once you finish', 'They join Review and return at growing gaps', 'They come back every day forever', 'They only appear on your certificate'], 1, 'Taken quizzes feed Review, which brings questions back just as you would start to forget.'),
      ],
    },
  ],
};
