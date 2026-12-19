/* eslint-disable react-hooks/set-state-in-effect */
import { useEffect, useState } from 'react'
import { UserRound } from 'lucide-react'
import { useSelector } from 'react-redux'
import { selectAccessToken } from '../../auth/authSelectors'
import { API_BASE_URL } from '../../../services/api/apiConfig'

export default function GuestAvatar({ user, className = 'h-10 w-10', iconSize = 19 }) {
  const token = useSelector(selectAccessToken)
  const [src, setSrc] = useState('')
  useEffect(() => {
    let active = true; let objectUrl = ''
    if (!user?.profileImage?.url) { setSrc(''); return () => { active = false } }
    if (/^(blob:|data:)/.test(user.profileImage.url)) { setSrc(user.profileImage.url); return () => { active = false } }
    if (!token) { setSrc(''); return () => { active = false } }
    fetch(`${API_BASE_URL}${user.profileImage.url.replace(/^\/api/, '')}`, { headers: { Authorization: `Bearer ${token}` } })
      .then((response) => response.ok ? response.blob() : Promise.reject(new Error('Image unavailable')))
      .then((blob) => { objectUrl = URL.createObjectURL(blob); if (active) setSrc(objectUrl) })
      .catch(() => { if (active) setSrc('') })
    return () => { active = false; if (objectUrl) URL.revokeObjectURL(objectUrl) }
  }, [token, user?.profileImage?.url])
  return <div className={`flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-brand-soft text-brand ${className}`} aria-label={user ? `${user.firstName || ''} ${user.lastName || ''}`.trim() : 'Profile'}>{src ? <img src={src} alt="" className="h-full w-full object-cover" /> : <UserRound size={iconSize} />}</div>
}
