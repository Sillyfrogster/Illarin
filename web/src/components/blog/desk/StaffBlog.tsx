"use client";

import { useState } from "react";
import { Panel } from "@/components/staff/parts";
import { Kinds } from "./Kinds";
import { NewPost, PostList } from "./PostList";
import { Writers } from "./Writers";

export function StaffBlog() {
  const [kind, setKind] = useState("");
  return (
    <Panel className="m-3 mt-0 min-h-0 flex-1 md:m-4 md:mt-0">
      <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 md:px-6">
        <Kinds kind={kind} onKind={setKind} />
        <div className="ml-auto flex items-center gap-2">
          <Writers />
          <NewPost />
        </div>
      </div>
      <div className="staff-posts min-h-0 flex-1 overflow-y-auto px-4 pt-3 pb-10 md:px-6">
        <PostList everyone kind={kind} />
      </div>
    </Panel>
  );
}
