export type FaqItem = {
  question: string;
  answer: string;
};

export const pricingFaqItems: FaqItem[] = [
  {
    question: "What counts as an AI generation vs an AI edit?",
    answer:
      "A generation starts something new: a song, a missing part, or a new pattern for a section. An edit changes what you already have. Each prompt you send uses one unit on one meter. The two meters are independent.",
  },
  {
    question: "Can I use music made on Free or Hobby commercially?",
    answer:
      "Yes. Every plan, Free included, covers commercial use for music you make in Melodex. Your WAV and MIDI exports are yours to release, sync, or sell, and the built-in sounds are cleared for that.",
  },
  {
    question: "What happens if I hit my monthly limit?",
    answer:
      "The studio stays fully usable. If one meter is empty, the other still works. New usage on the empty meter waits until the next UTC month on Free, or the next paid period, unless you upgrade.",
  },
  {
    question: "Can I switch plans or cancel anytime?",
    answer:
      "Yes. Upgrade now and you immediately get the paid period and that plan’s full generation and edit limits. If you cancel, paid meters stay until the period ends, then you return to Free (10 generations and 30 edits per UTC month). Projects and exports stay.",
  },
  {
    question: "Will I lose projects if I downgrade from Creator to Hobby?",
    answer:
      "Nothing gets deleted. Your projects stay. On Hobby the 15-tracks-per-project limit applies to adding tracks, but bigger projects still open, play, and export.",
  },
  {
    question: "What's in the full instrument & sample library?",
    answer:
      "Hobby starts you with 500+ instruments, 500+ MIDI clips, 250+ audio samples, and 100+ templates. Creator and Label open the whole thing, everything we ship now plus whatever we add later.",
  },
  {
    question: "Do I need Melodex Studio to keep my exports?",
    answer:
      "No. WAV, MIDI, and stems on Creator and Label are normal files you own for good. Open them in any DAW, share them, back them up. Your Melodex project stays editable whenever you return.",
  },
];

export const homeFaqItems: FaqItem[] = [
  {
    question: "What is Melodex Studio?",
    answer:
      "A studio where you describe what you want to hear and get real multitrack projects back. Instruments, MIDI, and audio you can change yourself.",
  },
  {
    question: "Do I need music theory to use it?",
    answer:
      "No. Describe the mood, name a reference, or hum something in. Melodex handles the harmony and arrangement, and you can change any note or chord after.",
  },
  {
    question: "Can I edit everything Melodex makes?",
    answer:
      "Yes. Every draft is a normal session with separate tempo, key, chords, drums, and instruments. Take what it gives you and shape it till it sounds like you.",
  },
  {
    question: "Can I use Melodex with my DAW?",
    answer:
      "Yes. Bounce MIDI, WAV, and stems on Creator and Label, then open them in Ableton, Logic, FL Studio, or anything else. Your Melodex session stays editable for next time.",
  },
  {
    question: "Who owns the music I create?",
    answer:
      "You do. Every plan includes commercial use for music you make in Melodex. Release it, sync it, sell it. The built-in sounds are cleared for that.",
  },
  {
    question: "What makes Melodex different from other AI music tools?",
    answer:
      "Most tools hand you a flat audio file. Melodex hands you tracks and MIDI, so you can keep editing, mixing, and finishing the song instead of starting over.",
  },
  {
    question: "Do I need to install anything heavy?",
    answer:
      "It is a small desktop app for Mac and Windows. Projects live in the cloud, instruments stream when you need them, and exports work offline once rendered.",
  },
  {
    question: "How do I get started?",
    answer:
      "Download the studio, start on Free, then move to Hobby, Creator, or Label when you want more AI. Write to us and we will help you pick.",
  },
];
