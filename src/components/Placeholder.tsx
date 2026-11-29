import type { LucideIcon } from 'lucide-react'

interface PlaceholderProps {
  title: string
  description: string
  icon: LucideIcon
}

export default function Placeholder({ title, description, icon: Icon }: PlaceholderProps) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
      <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-500">
        <Icon size={32} />
      </div>
      <h1 className="text-lg font-semibold text-gray-800">{title}</h1>
      <p className="text-sm text-gray-400">{description}</p>
    </div>
  )
}
