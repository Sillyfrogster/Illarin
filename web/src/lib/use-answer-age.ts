import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { type AgeAnswer, rememberAge } from "@/lib/age";
import { workKeys } from "@/lib/api/query";

export function useAnswerAge() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [pending, start] = useTransition();
  const answer = (given: AgeAnswer) => {
    rememberAge(given);
    void queryClient.invalidateQueries({ queryKey: workKeys.all });
    start(() => router.refresh());
  };
  return { answer, pending };
}
