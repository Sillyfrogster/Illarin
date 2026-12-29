import type { Focus } from "./cover-focus";
import type { Picture } from "./work-view";

export type Look = {
  id: string;
  name: string;
  picture: Picture;
  focus?: Focus;
  line?: string;
  greeting?: string;
  roles: string[];
};

const AT = { x: 50, y: 25 };

export const lookCrop = ({ focus = AT }: Look) => ({
  objectPosition: `${focus.x}% ${focus.y}%`,
});
