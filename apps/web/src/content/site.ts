export const profile = {
  name: "hnuu",
  greeting: "안녕하세요, hnuu입니다.",
  introduction: "이곳은 저의 작은 기록 공간입니다.",
};

export const pages = {
  home: { title: "Home", href: "/" },
  archive: {
    title: "Archive",
    href: "/archive/",
    message: "아직 작성한 글이 없습니다.",
  },
  paperRead: {
    title: "Paper Read",
    href: "/paper-read/",
    message: "아직 기록한 논문이 없습니다.",
  },
} as const;
