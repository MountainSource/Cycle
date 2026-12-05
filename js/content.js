// Cycle — phase information.
// Written to be plain and factual. "Some people find…" lines are offered as
// options, not instructions, and only where there's reasonable support for them.

export const PHASE_ORDER = ['menstrual', 'follicular', 'ovulatory', 'luteal'];

export const PHASES = {
  menstrual: {
    name: 'Menstrual',
    tagline: 'The lining sheds and the cycle resets.',
    timing: 'Day 1 to the last day of bleeding — usually 3 to 7 days.',
    hormones:
      'Oestrogen and progesterone are both at their lowest. Their drop at the end of the previous cycle is what triggers the uterine lining to shed. Behind the scenes, follicle-stimulating hormone (FSH) is already starting to rise, preparing the next batch of follicles in the ovaries.',
    body:
      'The uterus contracts to shed its lining, driven by chemicals called prostaglandins. These are behind cramps, and they can also affect the gut, which is why looser stools around day 1 or 2 are common. Blood loss means iron is lost too, and energy can dip for the first couple of days, particularly with heavier flow.',
    someFind: [
      'Heat on the lower abdomen or back, and gentle movement such as walking or stretching, eases cramps for many people.',
      'Anti-inflammatories like ibuprofen reduce prostaglandin production, which is why they tend to work better for period pain than paracetamol, especially when taken at the first sign of cramps. A pharmacist can advise on what suits.',
      'Iron-rich food (red meat, lentils, beans, leafy greens) is worth a thought when periods are heavy.',
    ],
    check:
      'Worth raising with a GP: needing to change a pad or tampon every 1–2 hours, passing clots larger than about 2.5cm, bleeding for more than 7 days, or pain that regularly stops normal activities.',
  },

  follicular: {
    name: 'Follicular',
    tagline: 'Oestrogen rises and the body builds towards ovulation.',
    timing: 'Technically starts on day 1 alongside the period; the app shows it from the end of bleeding until just before ovulation. This is the most variable part of the cycle.',
    hormones:
      'FSH stimulates several follicles in the ovaries; one becomes dominant and produces steadily more oestrogen. Rising oestrogen rebuilds the uterine lining and, near the end of this phase, reaches a peak that triggers ovulation.',
    body:
      'Because this phase varies most in length from cycle to cycle, it is the main reason a cycle runs early or late. Cervical fluid typically goes from dry or sticky to creamier and wetter as oestrogen climbs.',
    someFind: [
      'Some people find energy, mood and motivation lift as oestrogen rises, and that this is a good stretch for harder training or demanding work. The research on timing training to the cycle is still thin, so it is worth treating as something to notice rather than a rule.',
      'Some people notice clearer skin and better sleep in this phase.',
    ],
    check:
      'Worth raising with a GP: cycles that are regularly shorter than 21 days or longer than 35 days, or that vary by more than about a week from one to the next.',
  },

  ovulatory: {
    name: 'Ovulatory',
    tagline: 'An egg is released — the shortest phase.',
    timing: 'Around a day either side of ovulation, which usually happens about 14 days before the next period starts.',
    hormones:
      'Peak oestrogen triggers a surge of luteinising hormone (LH), and an egg is released roughly 24–36 hours later. Testosterone also rises a little around this point.',
    body:
      'The egg survives for about 12–24 hours, but sperm can survive for up to 5 days, so the fertile window spans roughly the five days before ovulation plus the day itself. Cervical fluid is at its clearest and most slippery. Some people feel a one-sided twinge or ache low in the abdomen (sometimes called mittelschmerz). After ovulation, resting body temperature rises slightly, by about 0.2–0.5°C.',
    someFind: [
      'Some people notice increased libido, confidence or sociability around ovulation.',
      'Ovulation timing shifts from cycle to cycle, so physical signs (cervical fluid, LH test strips, or temperature tracking) are far more precise than any calendar estimate, including this one.',
    ],
    check:
      "Note: the app's ovulation and fertile window dates are calendar estimates only. They are not reliable enough to use as contraception or to plan around a pregnancy.",
  },

  luteal: {
    name: 'Luteal',
    tagline: 'Progesterone takes the lead, then both hormones fall.',
    timing: 'From just after ovulation until the next period — usually 12 to 14 days, and fairly consistent for each person.',
    hormones:
      'The empty follicle becomes the corpus luteum, which produces progesterone and some oestrogen to keep the uterine lining ready. If the egg is not fertilised, the corpus luteum breaks down after about 10–14 days, both hormones fall, and the period starts.',
    body:
      'Progesterone raises resting temperature slightly and nudges the metabolic rate up, so increased appetite is common. In the last few days, as hormones drop, premenstrual symptoms can appear: bloating, breast tenderness, skin breakouts, disrupted sleep, and shifts in mood such as irritability or low mood.',
    someFind: [
      'Some people find regular sleep, regular meals and cutting back on caffeine or alcohol in the last week makes premenstrual symptoms less intense.',
      'Some people find steadier, moderate exercise feels better than very high-intensity work late in this phase, though this varies a lot.',
      "Tracking mood and energy here over a few cycles is one of the more useful things this app can do: patterns are often clearer in hindsight than they feel at the time.",
    ],
    check:
      'Worth raising with a GP: premenstrual symptoms that seriously affect work, relationships or day-to-day life. This can be premenstrual dysphoric disorder (PMDD), which is treatable.',
  },
};

export const LATE_INFO = {
  title: 'Later than expected',
  text:
    'Cycles vary, and stress, illness, travel, changes in sleep, weight or exercise can all delay ovulation and push a period back by days or weeks. The estimate here is only as good as the history behind it. If pregnancy is a possibility, a home test is reliable from the first day of a missed period. A GP is worth seeing if periods stop for three months or more, or if the pattern changes noticeably.',
};

export const ABOUT_ESTIMATES =
  'Predictions start from typical values (a 28-day cycle and a 5-day period) and adjust as cycles are logged. From three logged cycles the averages are based entirely on your own history, using the most recent six. Cycles that look like a missed log, or that are far outside the usual pattern, are left out. The predicted range narrows as cycles become more consistent and widens the further ahead it looks. Ovulation is estimated by counting back about 14 days from the next expected period.';
