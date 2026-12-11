"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { LinkIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef } from "react";
import { useForm } from "react-hook-form";
import type { z } from "zod";
import LoadingButton from "@/components/loading-button";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { displayLink, signupLink, suggestKey } from "@/lib/signup-campaigns/display";
import {
  emptyNewCampaignForm,
  newCampaignFormSchema,
  type NewCampaignFormValues,
} from "@/lib/signup-campaigns/form";
import { useTRPC } from "@/lib/trpc/client";
import { toast } from "sonner";

export default function NewCampaignDialog(props: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  webappUrl: string;
}) {
  const trpc = useTRPC();
  const router = useRouter();
  const queryClient = useQueryClient();
  // The key follows the name until the editor types a key of their own.
  const keyEdited = useRef(false);
  const form = useForm<NewCampaignFormValues, unknown, z.output<typeof newCampaignFormSchema>>({
    resolver: zodResolver(newCampaignFormSchema),
    defaultValues: emptyNewCampaignForm,
  });
  const create = useMutation(
    trpc.ext["signup-campaigns"].create.mutationOptions({
      onSuccess: async (campaign) => {
        toast.success(`Created ${campaign.label}`);
        await queryClient.invalidateQueries({
          queryKey: trpc.ext["signup-campaigns"].list.queryKey(),
        });
        router.push(`/tools/signup-campaigns/${campaign.key}`);
      },
    }),
  );
  const key = form.watch("key");

  const onOpenChange = (open: boolean) => {
    // Stays open while creating, so the editor sees the result (and is taken to the new campaign).
    if (!open && create.isPending) return;
    if (!open) {
      form.reset(emptyNewCampaignForm);
      keyEdited.current = false;
      create.reset();
    }
    props.onOpenChange(open);
  };

  return (
    <Dialog open={props.open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>New campaign</DialogTitle>
          <DialogDescription>
            It starts as a draft. Set its dates and activate it when it&apos;s ready.
          </DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form className="space-y-5" onSubmit={form.handleSubmit((v) => create.mutate(v))}>
            <FormField
              control={form.control}
              name="label"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Name</FormLabel>
                  <FormControl>
                    <Input
                      {...field}
                      autoFocus
                      placeholder="Winter fair 2026"
                      onChange={(e) => {
                        field.onChange(e);
                        if (!keyEdited.current) {
                          form.setValue("key", suggestKey(e.target.value), {
                            shouldValidate: form.formState.isSubmitted,
                          });
                        }
                      }}
                    />
                  </FormControl>
                  <FormDescription>
                    For the research team; participants don&apos;t see it.
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="key"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Key</FormLabel>
                  <FormControl>
                    <Input
                      {...field}
                      className="font-mono"
                      placeholder="winter-fair-2026"
                      autoComplete="off"
                      spellCheck={false}
                      onChange={(e) => {
                        keyEdited.current = e.target.value !== "";
                        field.onChange(e.target.value.toLowerCase().replace(/\s+/g, "-"));
                      }}
                    />
                  </FormControl>
                  <div className="flex items-center gap-1.5 rounded-md bg-muted px-3 py-2 text-sm text-muted-foreground">
                    <LinkIcon className="size-3.5 shrink-0" />
                    <span className="truncate">
                      {displayLink(signupLink(props.webappUrl, ""))}
                      <span className="font-medium text-foreground">{key || "…"}</span>
                    </span>
                  </div>
                  <FormDescription>
                    Becomes the signup link and the flag on new accounts. It can&apos;t be changed
                    or reused later.
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="internalNotes"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>
                    Notes <span className="font-normal text-muted-foreground">(optional)</span>
                  </FormLabel>
                  <FormControl>
                    <Textarea {...field} rows={2} placeholder="Where and how the link is shared" />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            {create.error && (
              <p role="alert" className="text-sm font-medium text-destructive">
                {create.error.message}
              </p>
            )}
            <DialogFooter className="gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={create.isPending}
                onClick={() => onOpenChange(false)}
              >
                Cancel
              </Button>
              <LoadingButton type="submit" isLoading={create.isPending}>
                Create campaign
              </LoadingButton>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
