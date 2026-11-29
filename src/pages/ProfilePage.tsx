import BodyProfileForm from '../components/profile/BodyProfileForm'

export default function ProfilePage() {
  return (
    <div className="flex h-full flex-col gap-3 py-4">
      <div className="px-4">
        <h1 className="text-lg font-semibold text-gray-800">我的</h1>
      </div>
      <BodyProfileForm />
    </div>
  )
}
