"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Pencil, Plus } from "lucide-react";
import type { CustomerDTO } from "@/server/queries/customers";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { CustomerForm } from "./customer-form";

/** Botão que abre o cadastro do cliente (novo ou edição) em diálogo. */
export function CustomerDialog({ customer }: { customer?: CustomerDTO }) {
  const t = useTranslations("customers");
  const tc = useTranslations("common");
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {customer ? (
          <Button variant="outline">
            <Pencil /> {tc("edit")}
          </Button>
        ) : (
          <Button size="lg">
            <Plus /> {t("new")}
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{customer ? customer.name : t("new")}</DialogTitle>
        </DialogHeader>
        <CustomerForm customer={customer} onDone={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}
