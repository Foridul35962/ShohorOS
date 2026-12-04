import type officerProjectsEn from "./officerProjects-en";

const officerProjectsBn: typeof officerProjectsEn = {
  title: "বিভাগীয় প্রকল্প",
  subtitle: "আপনার বিভাগের সব প্রকল্প। অগ্রগতি দেখতে একটি প্রকল্প খুলুন।",
  count: "{n}টি প্রকল্প",
  filters: {
    label: "প্রকল্প ফিল্টার করুন",
    search: "খুঁজুন",
    searchPlaceholder: "সমস্যার শিরোনাম দিয়ে খুঁজুন",
    status: "অবস্থা",
    allStatuses: "সব অবস্থা",
    apply: "খুঁজুন",
    clear: "ফিল্টার মুছুন",
  },
  card: {
    progress: "অগ্রগতি",
    days: "{n} দিন",
    overdue: "সময় পেরিয়ে গেছে",
    endsSoon: "শীঘ্রই শেষ",
    thumbAlt: "{title} এর ছবি",
    open: "প্রকল্প খুলুন",
  },
  showing: "{total}টির মধ্যে {from}-{to} দেখানো হচ্ছে",
  empty: {
    title: "এখনো কোনো প্রকল্প নেই",
    text: "আপনার বিভাগের প্রকল্পগুলো এখানে দেখা যাবে।",
    filteredTitle: "মিলে যাওয়া কোনো প্রকল্প নেই",
    filteredText: "অন্যভাবে খুঁজুন অথবা ফিল্টার মুছে দিন।",
  },
  error: {
    title: "প্রকল্প লোড করা যায়নি",
    retry: "আবার চেষ্টা করুন",
  },
  pagination: {
    prev: "আগের",
    next: "পরের",
    label: "প্রকল্পের পাতা",
  },
};

export default officerProjectsBn;