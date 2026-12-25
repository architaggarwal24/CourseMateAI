"use client";

import { create } from "zustand";

/** Is a fight on right now? The arena says so; whoever would interrupt one asks. */
export const useInFight = create<{ on: boolean }>()(() => ({ on: false }));
