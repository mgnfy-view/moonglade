import { MakerDesks } from '../features/maker/MakerDesks'

export default function MakerPage() {
  return (
    <main className="mx-auto max-w-[960px] px-4 py-7 sm:px-6 sm:py-10">
      <h1 className="mb-8 text-[34px] font-medium leading-[1.08] tracking-[-0.025em] sm:text-[42px]">Make markets</h1>
      <MakerDesks />
    </main>
  )
}
