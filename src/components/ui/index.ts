// The UI kit. Token-based (src/styles/tokens.css): the same components are Study-calm or Play-retro depending on the
// <ThemeScope> they sit in. Import from "@/components/ui". Public pages (landing, features, tools, legal, CBSE) import
// each component from its own file instead, so they never pull in the modal, tabs and toast code and the animation
// library behind them (src/test/public-bundle.test.ts).
export { default as Button, type ButtonProps, type ButtonVariant } from "./Button";
export { default as ButtonLink, type ButtonLinkProps } from "./ButtonLink";
export { default as Input, type InputProps } from "./Input";
export { default as Select, type SelectProps } from "./Select";
export { default as Textarea, type TextareaProps } from "./Textarea";
export { default as Checkbox, type CheckboxProps } from "./Checkbox";
export { default as Card, type CardProps } from "./Card";
export { default as Modal, type ModalProps } from "./Modal";
export { default as Tabs, type TabsProps, type TabItem } from "./Tabs";
export { toast, ToastHost, type ToastOptions, type ApiErrorToastOptions } from "./Toast";
export { default as Skeleton, type SkeletonProps } from "./Skeleton";
export { default as EmptyState, type EmptyStateProps } from "./EmptyState";
export { default as Badge, type BadgeProps, type BadgeTone } from "./Badge";
export { default as ErrorState, ErrorActions, type ErrorStateProps } from "./ErrorState";
export { default as Tooltip, type TooltipProps } from "./Tooltip";
export { default as Meter, meterTone, type MeterProps, type MeterTone } from "./Meter";
export { useFeedback, type Feedback } from "./useFeedback";
