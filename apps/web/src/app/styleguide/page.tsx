import { Heading, Badge, Button, Input, cn, cva } from '@ultra-craft/ui';
import { secondaryCopy as text } from '@/constants/secondary';
const styles = { root: cva('space-y-6'), title: cva('text-page font-semibold'), row: cva('flex flex-wrap gap-3'), note: cva('text-sm text-muted-foreground'), field: cva('grid max-w-md gap-3') };
export default function Page() {
  return <section className={cn(styles.root())}><Heading as="h1" variant="page" titleClassName={cn(styles.title())}>{text.specimenTitle}</Heading><p className={cn(styles.note())}>{text.specimenHelp}</p><div className={cn(styles.row())}><Button>{text.primary}</Button><Button variant="secondary">{text.secondary}</Button><Button variant="ghost">{text.ghost}</Button><Button variant="destructive">{text.destructive}</Button><Button disabled>{text.disabled}</Button></div><div className={cn(styles.row())}><Badge>{text.enabled}</Badge><Badge variant="secondary">{text.disabled}</Badge><Badge variant="warning">{text.remaining}</Badge></div><label className={cn(styles.field())}>{text.field}<Input aria-describedby="specimen-help" /><span id="specimen-help" className={cn(styles.note())}>{text.helper}</span></label></section>;
}
