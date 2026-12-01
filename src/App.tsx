import { useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase, supabaseConfigured } from './lib/supabase'
import type { Database, Json } from './lib/database.types'
import playerIllustration from './assets/football-player.svg'
import {
  ArrowRight,
  ArrowUpRight,
  Archive,
  Bell,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Clock3,
  CreditCard,
  Filter,
  LayoutDashboard,
  LockKeyhole,
  LogOut,
  Menu,
  MessageCircle,
  Pin,
  Pencil,
  Plus,
  Search,
  Send,
  Settings,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Sparkles,
  Ticket,
  Trash2,
  TrendingUp,
  Trophy,
  Users,
  X,
  Zap,
} from 'lucide-react'
import './App.css'

type Role = 'user' | 'admin'
type Page = 'home' | 'how' | 'community' | 'dashboard' | 'admin' | 'admin-auth' | 'cart'
type OrderStatus = 'Pending Payment' | 'Paid' | 'Processing' | 'Completed' | 'Cancelled'
type Game = {
  id: string
  home: string
  away: string
  league: string
  kickoff: string
  price: number
  score: string
  matchDate?: string
  homeLogo?: string
  awayLogo?: string
  homeColor: string
  awayColor: string
  published: boolean
  archived?: boolean
}
type UserProfile = { id: string; name: string; email: string; telegram: string; role: Role; active?: boolean }
type Order = { id: string; userId: string; gameIds: string[]; gameSnapshots?: Game[]; total: number; currency?: string; status: OrderStatus; createdAt: string }
type Booking = { id: string; userId: string; orderId?: string | null; gameIds: string[]; gameSnapshots?: Game[]; createdAt: string; status: string }
type Announcement = { id: string; text: string; createdAt: string; pinned: boolean; image?: string }
type PlatformSettings = { currency: string }
type ProfileDraft = { userId: string; name: string; telegram: string }
type PersistOptions<T> = [T, (value: T | ((current: T) => T)) => void]
type ProfileRow = Database['public']['Tables']['profiles']['Row']
type GameRow = Database['public']['Tables']['games']['Row']
type OrderRow = Database['public']['Tables']['orders']['Row']
type BookingRow = Database['public']['Tables']['bookings']['Row']
type AnnouncementRow = Database['public']['Tables']['announcements']['Row']
type PredictionRow = Database['public']['Tables']['predictions']['Row']

function reportStorageIssue(message: string, error: unknown) {
  console.error(message, error)
  window.setTimeout(() => window.dispatchEvent(new CustomEvent('instantbuilds:storage-error', { detail: message })), 0)
}

const leagues = ['All competitions', 'Premier League', 'La Liga', 'Serie A', 'Bundesliga', 'Ligue 1', 'Other']
const TODAY_ISO = new Date().toISOString().slice(0, 10)
const TODAY_LABEL = new Date(`${TODAY_ISO}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'long', day: '2-digit', month: 'long' }).toUpperCase()
const currencyOptions = [
  { code: 'PEN', name: 'Peruvian sol' },
  { code: 'NGN', name: 'Nigerian naira' },
  { code: 'USD', name: 'US dollar' },
  { code: 'GBP', name: 'British pound' },
  { code: 'EUR', name: 'Euro' },
  { code: 'GHS', name: 'Ghanaian cedi' },
  { code: 'KES', name: 'Kenyan shilling' },
  { code: 'ZAR', name: 'South African rand' },
]
const initialPlatformSettings: PlatformSettings = { currency: 'PEN' }
function useStoredState<T>(key: string, initialValue: T): PersistOptions<T> {
  const [value, setValue] = useState<T>(() => {
    try {
      const saved = localStorage.getItem(key)
      return saved ? (JSON.parse(saved) as T) : initialValue
    } catch (error) {
      reportStorageIssue(`Unable to restore ${key} from browser storage. Starter data was loaded instead.`, error)
      return initialValue
    }
  })
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(value))
    } catch (error) {
      reportStorageIssue(`Unable to save ${key} to browser storage. Changes may not persist.`, error)
    }
  }, [key, value])
  return [value, setValue]
}

const money = (amount: number, currency: string) => new Intl.NumberFormat('es-PE', { style: 'currency', currency }).format(amount)
const shortDate = (date: string) => new Date(date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
const formatGameDate = (date?: string) => new Date(`${date ?? TODAY_ISO}T12:00:00`).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }).toUpperCase()
const initials = (name: string) => name.split(' ').map((part) => part[0]).join('').slice(0, 2).toUpperCase()
const makeId = (prefix: string) => `${prefix}-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`
const isGameArchived = (game: Game) => Boolean(game.archived || (game.matchDate && game.matchDate < TODAY_ISO))
const formatAnnouncementDate = (date: string) => {
  const parsed = new Date(date)
  return Number.isNaN(parsed.getTime()) ? date : parsed.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
}

function isJsonObject(value: Json): value is { [key: string]: Json | undefined } {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function gameFromRow(row: GameRow): Game {
  return {
    id: row.id,
    home: row.home,
    away: row.away,
    league: row.league,
    kickoff: row.kickoff,
    matchDate: row.match_date,
    price: Number(row.price),
    score: '',
    homeLogo: row.home_logo ?? undefined,
    awayLogo: row.away_logo ?? undefined,
    homeColor: row.home_color,
    awayColor: row.away_color,
    published: row.published,
    archived: row.archived,
  }
}

function gameFromSnapshot(value: Json): Game | null {
  if (!isJsonObject(value)) return null
  const { id, home, away, league, kickoff, price, score, homeColor, awayColor } = value
  if (typeof id !== 'string' || typeof home !== 'string' || typeof away !== 'string' || typeof league !== 'string' || typeof kickoff !== 'string' || typeof price !== 'number' || (score !== undefined && typeof score !== 'string') || typeof homeColor !== 'string' || typeof awayColor !== 'string') return null
  return {
    id, home, away, league, kickoff, price, score: typeof score === 'string' ? score : '', homeColor, awayColor,
    matchDate: typeof value.matchDate === 'string' ? value.matchDate : undefined,
    homeLogo: typeof value.homeLogo === 'string' ? value.homeLogo : undefined,
    awayLogo: typeof value.awayLogo === 'string' ? value.awayLogo : undefined,
    published: value.published === true,
    archived: value.archived === true,
  }
}

function snapshotsFromJson(value: Json): Game[] {
  return Array.isArray(value) ? value.map(gameFromSnapshot).filter((game): game is Game => game !== null) : []
}

function profileFromRow(row: ProfileRow): UserProfile {
  return { id: row.id, name: row.full_name, email: row.email, telegram: row.telegram, role: row.role, active: row.active }
}

function orderFromRow(row: OrderRow): Order {
  return { id: row.id, userId: row.user_id, gameIds: row.game_ids, gameSnapshots: snapshotsFromJson(row.game_snapshots), total: Number(row.total), currency: row.currency, status: row.status, createdAt: row.created_at }
}

function bookingFromRow(row: BookingRow): Booking {
  return { id: row.id, userId: row.user_id, orderId: row.order_id, gameIds: row.game_ids, gameSnapshots: snapshotsFromJson(row.game_snapshots), createdAt: row.created_at, status: row.status }
}

function announcementFromRow(row: AnnouncementRow): Announcement {
  return { id: row.id, text: row.text, createdAt: row.created_at, pinned: row.pinned, image: row.image ?? undefined }
}

function App() {
  const [games, setGames] = useState<Game[]>([])
  const [users, setUsers] = useState<UserProfile[]>([])
  const [predictionScores, setPredictionScores] = useState<Record<string, string>>({})
  const [orders, setOrders] = useState<Order[]>([])
  const [bookings, setBookings] = useState<Booking[]>([])
  const [announcements, setAnnouncements] = useState<Announcement[]>([])
  const [currentUserId, setCurrentUserId] = useState<string | null>(null)
  const [cart, setCart] = useStoredState<string[]>('instantbuilds.v3.cart', [])
  const [platformSettings, setPlatformSettings] = useState<PlatformSettings>(initialPlatformSettings)
  const [backendError, setBackendError] = useState('')
  const [isLoading, setIsLoading] = useState(true)
  const [isRecoverySession, setIsRecoverySession] = useState(false)
  const [page, setPage] = useState<Page>(() => window.location.pathname === '/admin' ? 'admin-auth' : 'home')
  const [leagueFilter, setLeagueFilter] = useState('All competitions')
  const [query, setQuery] = useState('')
  const [authOpen, setAuthOpen] = useState(false)
  const [authMode, setAuthMode] = useState<'signin' | 'signup' | 'reset'>('signin')
  const [adminAuthMode, setAdminAuthMode] = useState<'signin' | 'signup'>('signin')
  const [error, setError] = useState('')
  const [adminRegistrationNotice, setAdminRegistrationNotice] = useState('')
  const [isAdminSubmitting, setIsAdminSubmitting] = useState(false)
  const [dashboardTab, setDashboardTab] = useState('Overview')
  const [adminTab, setAdminTab] = useState('Overview')
  const [bookingOrderReference, setBookingOrderReference] = useState('')
  const [isCreatingBooking, setIsCreatingBooking] = useState(false)
  const [toast, setToast] = useState('')
  const [mobileMenu, setMobileMenu] = useState(false)
  const [navActive, setNavActive] = useState('Home')
  const [checkoutOrder, setCheckoutOrder] = useState<Order | null>(null)
  const [newGameOpen, setNewGameOpen] = useState(false)
  const [editingGame, setEditingGame] = useState<Game | null>(null)
  const [newGameLogos, setNewGameLogos] = useState({ home: '', away: '' })
  const [teamLogoLookup, setTeamLogoLookup] = useState({ home: '', away: '' })
  const logoLookupRequestIds = useRef({ home: 0, away: 0 })
  const [newAnnouncement, setNewAnnouncement] = useState('')
  const [announcementImage, setAnnouncementImage] = useState('')
  const [editingAnnouncementId, setEditingAnnouncementId] = useState<string | null>(null)
  const [adminSearch, setAdminSearch] = useState('')
  const [profileDraft, setProfileDraft] = useState<ProfileDraft | null>(null)

  const user = users.find((item) => item.id === currentUserId) ?? null
  const activeCurrency = currencyOptions.some((option) => option.code === platformSettings.currency) ? platformSettings.currency : initialPlatformSettings.currency
  const formatMoney = (amount: number) => money(amount, activeCurrency)
  const activeProfileDraft = user
    ? profileDraft?.userId === user.id
      ? profileDraft
      : { userId: user.id, name: user.name, telegram: user.telegram }
    : null
  const isAdmin = user?.role === 'admin'
  const visibleGames = useMemo(
    () => games.filter((game) => game.published && !isGameArchived(game) && (leagueFilter === 'All competitions' || game.league === leagueFilter) && `${game.home} ${game.away} ${game.league}`.toLowerCase().includes(query.toLowerCase())),
    [games, leagueFilter, query],
  )
  const featuredGame = visibleGames[0]
  const cartGames = cart.map((id) => games.find((game) => game.id === id)).filter((game): game is Game => Boolean(game))
  const cartTotal = cartGames.reduce((total, game) => total + game.price, 0)
  const recordedRevenue = orders.filter((order) => ['Paid', 'Processing', 'Completed'].includes(order.status) && (order.currency ?? 'NGN') === activeCurrency).reduce((sum, order) => sum + order.total, 0)
  const myOrders = orders.filter((order) => order.userId === user?.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  const myBookings = bookings.filter((booking) => booking.userId === user?.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  const confirmedOrdersToBook = myOrders.filter((order) =>
    ['Paid', 'Processing', 'Completed'].includes(order.status) && !myBookings.some((booking) => booking.orderId === order.id),
  )
  const purchasedGames = [...new Map(myOrders.filter((order) => ['Paid', 'Processing', 'Completed'].includes(order.status)).flatMap((order) => order.gameSnapshots ?? order.gameIds.map((id) => games.find((game) => game.id === id)).filter((game): game is Game => Boolean(game))).map((game) => [game.id, { ...game, score: predictionScores[game.id] ?? '' }] as const)).values()]

  useEffect(() => {
    const handlePopState = () => setPage(window.location.pathname === '/admin' ? (isAdmin ? 'admin' : 'admin-auth') : 'home')
    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [isAdmin])

  useEffect(() => {
    const client = supabase
    if (!client) return

    let active = true
    const handleLoadError = (error: unknown) => {
      if (!active) return
      const detail = error instanceof Error ? error.message : String(error)
      setBackendError(`Supabase request failed: ${detail}`)
      setIsLoading(false)
    }
    const loadPlatformData = async (session: Session | null, openAdmin = false) => {
      setIsLoading(true)
      const [gamesResult, announcementsResult, settingsResult] = await Promise.all([
        client.from('games').select('*').order('match_date', { ascending: true }),
        client.from('announcements').select('*').order('created_at', { ascending: false }),
        client.from('platform_settings').select('*').eq('id', 'global').maybeSingle(),
      ])
      const publicError = gamesResult.error ?? announcementsResult.error ?? settingsResult.error
      if (publicError) {
        if (active) {
          setBackendError(`Supabase could not load platform data: ${publicError.message}. Apply the SQL migration in supabase/migrations to this project.`)
          setIsLoading(false)
        }
        return
      }

      let profileRows: ProfileRow[] = []
      let orderRows: OrderRow[] = []
      let bookingRows: BookingRow[] = []
      let predictionRows: PredictionRow[] = []
      if (session) {
        const [profilesResult, ordersResult, bookingsResult, predictionsResult] = await Promise.all([
          client.from('profiles').select('*'),
          client.from('orders').select('*').order('created_at', { ascending: false }),
          client.from('bookings').select('*').order('created_at', { ascending: false }),
          client.from('predictions').select('*'),
        ])
        const privateError = profilesResult.error ?? ordersResult.error ?? bookingsResult.error ?? predictionsResult.error
        if (privateError) {
          if (active) {
            setBackendError(`Supabase could not load account data: ${privateError.message}. Check that the migration and row-level security policies are installed.`)
            setIsLoading(false)
          }
          return
        }
        profileRows = profilesResult.data ?? []
        orderRows = ordersResult.data ?? []
        bookingRows = bookingsResult.data ?? []
        predictionRows = predictionsResult.data ?? []
      }

      if (!active) return
      const mappedProfiles = profileRows.map(profileFromRow)
      const scoreMap = Object.fromEntries(predictionRows.map((row) => [row.game_id, row.score] as const))
      const adminView = mappedProfiles.find((profile) => profile.id === session?.user.id)?.role === 'admin'
      setPredictionScores(scoreMap)
      setGames((gamesResult.data ?? []).map((row) => ({ ...gameFromRow(row), score: adminView ? scoreMap[row.id] ?? '' : '' })))
      setAnnouncements((announcementsResult.data ?? []).map(announcementFromRow))
      setPlatformSettings({ currency: settingsResult.data?.currency ?? initialPlatformSettings.currency })
      setUsers(mappedProfiles)
      setOrders(orderRows.map(orderFromRow))
      setBookings(bookingRows.map(bookingFromRow))
      setCurrentUserId(session?.user.id ?? null)
      if (openAdmin && mappedProfiles.find((profile) => profile.id === session?.user.id)?.role === 'admin') {
        if (window.location.pathname !== '/admin') window.history.replaceState({ page: 'admin' }, '', '/admin')
        setPage('admin')
      }
      setBackendError('')
      setIsLoading(false)
    }

    const { data: { subscription } } = client.auth.onAuthStateChange((event, session) => {
      if (!active) return
      setCurrentUserId(session?.user.id ?? null)
      if (event === 'PASSWORD_RECOVERY') {
        setIsRecoverySession(true)
        setAuthMode('reset')
        setAuthOpen(true)
      }
      window.setTimeout(() => {
        if (active) void loadPlatformData(session, event === 'SIGNED_IN' || event === 'INITIAL_SESSION').catch(handleLoadError)
      }, 0)
    })

    void client.auth.getSession().then(({ data, error: sessionError }) => {
      if (!active) return
      if (sessionError) {
        setBackendError(`Supabase session could not be restored: ${sessionError.message}`)
        setIsLoading(false)
        return
      }
      setCurrentUserId(data.session?.user.id ?? null)
      void loadPlatformData(data.session, true).catch(handleLoadError)
    }).catch(handleLoadError)

    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [])

  useEffect(() => {
    const client = supabase
    if (!client || !currentUserId) return

    const channel = client
      .channel(`prediction-scores-${currentUserId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'predictions' }, (payload) => {
        if (payload.eventType === 'DELETE') {
          const gameId = payload.old.game_id
          if (typeof gameId !== 'string') return
          setPredictionScores((current) => {
            const updated = { ...current }
            delete updated[gameId]
            return updated
          })
          if (isAdmin) setGames((current) => current.map((game) => game.id === gameId ? { ...game, score: '' } : game))
          return
        }

        const gameId = payload.new.game_id
        const score = payload.new.score
        if (typeof gameId !== 'string' || typeof score !== 'string') return
        setPredictionScores((current) => ({ ...current, [gameId]: score }))
        if (isAdmin) setGames((current) => current.map((game) => game.id === gameId ? { ...game, score } : game))
      })
      .subscribe((status, error) => {
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          console.error('Live prediction score updates could not be subscribed.', error)
          setToast('Live score updates are unavailable. Refresh to see the latest predictions.')
        }
      })

    return () => {
      void client.removeChannel(channel)
    }
  }, [currentUserId, isAdmin])

  useEffect(() => {
    const client = supabase
    if (!client) return

    const channel = client
      .channel('public-community-updates')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'announcements' }, (payload) => {
        if (payload.eventType === 'DELETE') {
          const announcementId = payload.old.id
          if (typeof announcementId === 'string') {
            setAnnouncements((current) => current.filter((announcement) => announcement.id !== announcementId))
          }
          return
        }

        const row = payload.new
        if (typeof row.id !== 'string' || typeof row.text !== 'string' || typeof row.created_at !== 'string' || typeof row.pinned !== 'boolean') return
        const announcement: Announcement = {
          id: row.id,
          text: row.text,
          createdAt: row.created_at,
          pinned: row.pinned,
          image: typeof row.image === 'string' ? row.image : undefined,
        }
        setAnnouncements((current) => [announcement, ...current.filter((item) => item.id !== announcement.id)]
          .sort((left, right) => right.createdAt.localeCompare(left.createdAt)))
      })
      .subscribe((status, error) => {
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          console.error('Live Community updates could not be subscribed.', error)
          setToast('Live Community updates are unavailable. Refresh to see the latest posts.')
        }
      })

    return () => {
      void client.removeChannel(channel)
    }
  }, [])

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(''), 2800)
    return () => window.clearTimeout(timer)
  }, [toast])

  useEffect(() => {
    const handleStorageIssue = (event: Event) => {
      if (event instanceof CustomEvent && typeof event.detail === 'string') setToast(event.detail)
    }
    window.addEventListener('instantbuilds:storage-error', handleStorageIssue)
    return () => window.removeEventListener('instantbuilds:storage-error', handleStorageIssue)
  }, [])

  const goTo = (nextPage: Page) => {
    if ((nextPage === 'dashboard' || nextPage === 'cart') && !user) {
      setAuthMode('signin')
      setAuthOpen(true)
      setError('')
      return
    }
    if (nextPage === 'admin' && !isAdmin) {
      if (!user) {
        setAuthMode('signin')
        setAuthOpen(true)
        setError('Sign in with your administrator account to open the Admin Studio.')
      } else {
        setToast('Administrator access is restricted.')
      }
      return
    }
    if (nextPage === 'admin' && window.location.pathname !== '/admin') window.history.pushState({ page: 'admin' }, '', '/admin')
    else if (nextPage !== 'admin-auth' && window.location.pathname === '/admin') window.history.pushState({ page: nextPage }, '', '/')
    setPage(nextPage)
    setNavActive(nextPage === 'home' ? 'Home' : nextPage === 'how' ? 'How it works' : nextPage === 'community' ? 'Community' : '')
    setMobileMenu(false)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const openAdminPage = () => {
    if (window.location.pathname !== '/admin') window.history.pushState({ page: 'admin-auth' }, '', '/admin')
    setPage(isAdmin ? 'admin' : 'admin-auth')
    setAdminAuthMode('signin')
    setAdminRegistrationNotice('')
    setError('')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const showGames = () => {
    if (window.location.pathname === '/admin') window.history.pushState({ page: 'home' }, '', '/')
    setNavActive('Games')
    setMobileMenu(false)
    if (page !== 'home') setPage('home')
    window.setTimeout(() => document.getElementById('daily-games')?.scrollIntoView({ behavior: 'smooth' }), 50)
  }

  const addToCart = (gameId: string) => {
    if (!user) {
      setAuthMode('signin')
      setAuthOpen(true)
      setToast('Create an account or sign in to add a prediction.')
      return
    }
    setCart((current) => current.includes(gameId) ? current : [...current, gameId])
    setToast(cart.includes(gameId) ? 'This prediction is already in your cart.' : 'Prediction added to your cart.')
  }

  const signOut = async () => {
    if (!supabase) return
    const { error: signOutError } = await supabase.auth.signOut()
    if (signOutError) {
      setToast(`Sign out failed: ${signOutError.message}`)
      return
    }
    if (window.location.pathname === '/admin') window.history.replaceState(null, '', '/')
    setPage('home')
    setToast('You have signed out.')
  }

  const handleAdminAuth = async (form: FormData) => {
    if (!supabase) {
      setError('Supabase is not configured. Add the project settings to .env.local.')
      return
    }

    const email = String(form.get('email') ?? '').trim().toLowerCase()
    const password = String(form.get('password') ?? '')
    setError('')
    setAdminRegistrationNotice('')
    setIsAdminSubmitting(true)
    try {
      if (adminAuthMode === 'signin') {
        const { data, error: signInError } = await supabase.auth.signInWithPassword({ email, password })
        if (signInError) {
          setError(signInError.message)
          return
        }

        const { data: profile, error: profileError } = await supabase
          .from('profiles')
          .select('role')
          .eq('id', data.user.id)
          .maybeSingle()
        if (profileError) {
          await supabase.auth.signOut()
          setError(`Could not verify administrator access: ${profileError.message}`)
          return
        }
        if (profile?.role !== 'admin') {
          await supabase.auth.signOut()
          setError('This account does not have administrator access.')
          return
        }

        window.history.replaceState({ page: 'admin' }, '', '/admin')
        setPage('admin')
        setToast('Administrator signed in.')
        return
      }

      const name = String(form.get('name') ?? '').trim()
      const key = String(form.get('adminKey') ?? '')
      if (name.length < 2 || !email || password.length < 6 || !key) {
        setError('Enter your name, a valid email, a password of at least 6 characters and the registration key.')
        return
      }

      const { data: keyAccepted, error: keyError } = await supabase.rpc('request_admin_registration', {
        p_email: email,
        p_key: key,
      })
      if (keyError) {
        setError(`Admin registration is unavailable: ${keyError.message}`)
        return
      }
      if (!keyAccepted) {
        setError('Registration could not be approved. Check that the key hash is configured in Supabase, the email is not already registered, and retry after 15 minutes if you have made 8 attempts.')
        return
      }

      const { error: signUpError } = await supabase.auth.signUp({
        email,
        password,
        options: { data: { full_name: name }, emailRedirectTo: window.location.origin },
      })
      if (signUpError) {
        setError(signUpError.message)
        return
      }

      setAdminAuthMode('signin')
      setAdminRegistrationNotice('Admin account created. Confirm the email address, then sign in here.')
    } catch (authError) {
      setError(authError instanceof Error ? authError.message : String(authError))
    } finally {
      setIsAdminSubmitting(false)
    }
  }

  const handleAuth = async (form: FormData) => {
    if (!supabase) {
      setError('Supabase is not configured. Add the project settings to .env.local.')
      return
    }
    const email = String(form.get('email') ?? '').trim().toLowerCase()
    const password = String(form.get('password') ?? '')
    setError('')
    if ((authMode !== 'reset' || !isRecoverySession) && !email || (authMode !== 'reset' || isRecoverySession) && password.length < 6) {
      setError(authMode === 'reset' && !isRecoverySession ? 'Enter the email address for your account.' : 'Enter a valid email and a password of at least 6 characters.')
      return
    }

    if (authMode === 'signin') {
      const { error: signInError } = await supabase.auth.signInWithPassword({ email, password })
      if (signInError) {
        setError(signInError.message)
        return
      }
      setAuthOpen(false)
      setToast('Signed in successfully.')
      return
    }

    if (authMode === 'reset' && !isRecoverySession) {
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin })
      if (resetError) {
        setError(resetError.message)
        return
      }
      setAuthOpen(false)
      setToast('Password reset link sent. Check your email.')
      return
    }

    if (authMode === 'reset' && isRecoverySession) {
      const { error: passwordError } = await supabase.auth.updateUser({ password })
      if (passwordError) {
        setError(passwordError.message)
        return
      }
      setIsRecoverySession(false)
      setAuthMode('signin')
      setAuthOpen(false)
      setError('')
      setToast('Password updated. You can now sign in with your new password.')
      return
    }

    const name = String(form.get('name') ?? '').trim()
    if (name.length < 2) {
      setError('Please enter your full name.')
      return
    }
    const { data, error: signUpError } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { full_name: name }, emailRedirectTo: window.location.origin },
    })
    if (signUpError) {
      setError(signUpError.message)
      return
    }
    setAuthOpen(false)
    setToast(data.session ? 'Your account is ready. Welcome to Instant Bets.' : 'Check your email to confirm your account and sign in.')
  }

  const placeOrder = async () => {
    if (!supabase || !user || cartGames.length === 0) return
    const { data, error: orderError } = await supabase.from('orders').insert({
      id: makeId('IB'),
      user_id: user.id,
      game_ids: [...cart],
    }).select('*').single()
    if (orderError) {
      setToast(`Could not create the order: ${orderError.message}`)
      return
    }
    const order = orderFromRow(data)
    setOrders((current) => [order, ...current])
    setCart([])
    setCheckoutOrder(order)
    setPage('dashboard')
    setDashboardTab('My Orders')
  }

  const createBookingFromOrderReference = async () => {
    if (!supabase || !user || !bookingOrderReference.trim() || isCreatingBooking) return
    setIsCreatingBooking(true)
    try {
      const { data: bookingId, error: bookingError } = await supabase.rpc('create_booking_from_order_reference', {
        p_order_reference: bookingOrderReference.trim(),
      })
      if (bookingError) {
        setToast(`Could not create the live booking: ${bookingError.message}`)
        return
      }
      if (!bookingId) {
        setToast('Could not create the live booking: Supabase returned no booking reference.')
        return
      }

      const existingBooking = bookings.find((booking) => booking.id === bookingId)
      if (existingBooking) {
        setToast(`This order is already booked with reference ${existingBooking.id}.`)
        return
      }
      const { data, error: loadBookingError } = await supabase.from('bookings').select('*').eq('id', bookingId).single()
      if (loadBookingError) {
        setToast(`Booking ${bookingId} was created, but could not be loaded: ${loadBookingError.message}`)
        return
      }
      const booking = bookingFromRow(data)
      setBookings((current) => [booking, ...current])
      setBookingOrderReference('')
      setToast(`Live reference ${booking.id} created. No bet was placed.`)
    } catch (bookingError) {
      const message = bookingError instanceof Error ? bookingError.message : 'An unexpected error occurred.'
      console.error('Could not create a live booking from an order reference.', bookingError)
      setToast(`Could not create the live booking: ${message}`)
    } finally {
      setIsCreatingBooking(false)
    }
  }

  const saveProfile = async () => {
    if (!supabase || !user || !activeProfileDraft) return
    if (activeProfileDraft.name.trim().length < 2) {
      setToast('Please enter your full name.')
      return
    }
    const name = activeProfileDraft.name.trim()
    const telegram = activeProfileDraft.telegram.trim()
    const { error: profileError } = await supabase.from('profiles').update({ full_name: name, telegram }).eq('id', user.id)
    if (profileError) {
      setToast(`Could not save your profile: ${profileError.message}`)
      return
    }
    setUsers((current) => current.map((item) => item.id === user.id ? { ...item, name, telegram } : item))
    setToast('Profile settings saved.')
  }

  const createAnnouncement = async () => {
    if (!supabase) return
    if (!newAnnouncement.trim()) return
    if (editingAnnouncementId) {
      const { data, error: announcementError } = await supabase.from('announcements').update({
        text: newAnnouncement.trim(),
        image: announcementImage || null,
      }).eq('id', editingAnnouncementId).select('*').single()
      if (announcementError) {
        setToast(`Could not update the announcement: ${announcementError.message}`)
        return
      }
      const updatedAnnouncement = announcementFromRow(data)
      setAnnouncements((current) => current.map((item) => item.id === editingAnnouncementId ? updatedAnnouncement : item))
      setEditingAnnouncementId(null)
      setNewAnnouncement('')
      setAnnouncementImage('')
      setToast('Announcement updated.')
      return
    }
    const { data, error: announcementError } = await supabase.from('announcements').insert({
      id: makeId('ANN'),
      text: newAnnouncement.trim(),
      pinned: false,
      image: announcementImage || null,
    }).select('*').single()
    if (announcementError) {
      setToast(`Could not publish the announcement: ${announcementError.message}`)
      return
    }
    setAnnouncements((current) => [announcementFromRow(data), ...current])
    setNewAnnouncement('')
    setAnnouncementImage('')
    setToast('Announcement published to the community.')
  }

  const toggleAnnouncementPin = async (announcement: Announcement) => {
    if (!supabase) return
    const { error: pinError } = await supabase.from('announcements').update({ pinned: !announcement.pinned }).eq('id', announcement.id)
    if (pinError) {
      setToast(`Could not update the announcement: ${pinError.message}`)
      return
    }
    setAnnouncements((current) => current.map((item) => item.id === announcement.id ? { ...item, pinned: !item.pinned } : item))
  }

  const deleteAnnouncement = async (announcementId: string) => {
    if (!supabase) return
    const { error: deleteError } = await supabase.from('announcements').delete().eq('id', announcementId)
    if (deleteError) {
      setToast(`Could not delete the announcement: ${deleteError.message}`)
      return
    }
    setAnnouncements((current) => current.filter((item) => item.id !== announcementId))
    if (editingAnnouncementId === announcementId) {
      setEditingAnnouncementId(null)
      setNewAnnouncement('')
      setAnnouncementImage('')
    }
    setToast('Announcement deleted.')
  }

  const updateOrder = async (orderId: string, status: OrderStatus) => {
    if (!supabase) return
    const { error: updateError } = await supabase.from('orders').update({ status }).eq('id', orderId)
    if (updateError) {
      setToast(`Could not update order status: ${updateError.message}`)
      return
    }
    setOrders((current) => current.map((order) => order.id === orderId ? { ...order, status } : order))
    setToast(`Order status updated to ${status}.`)
  }

  const updateBooking = async (bookingId: string, status: string) => {
    if (!supabase) return
    const { error: updateError } = await supabase.from('bookings').update({ status }).eq('id', bookingId)
    if (updateError) {
      setToast(`Could not update booking status: ${updateError.message}`)
      return
    }
    setBookings((current) => current.map((booking) => booking.id === bookingId ? { ...booking, status } : booking))
    setToast('Booking status updated.')
  }

  const addGame = async (form: FormData) => {
    if (!supabase) return
    const home = String(form.get('home') ?? '').trim()
    const away = String(form.get('away') ?? '').trim()
    const price = Number(form.get('price'))
    const score = String(form.get('score') ?? '').trim()
    if (!home || !away || !score || !Number.isFinite(price) || price <= 0) {
      setToast('Enter both team names, a correct-score prediction and a valid game price.')
      return
    }
    const newGame: Game = {
      id: makeId('GM'),
      home,
      away,
      league: String(form.get('league') ?? 'Premier League') === 'Other competitions' ? 'Other' : String(form.get('league') ?? 'Premier League'),
      kickoff: String(form.get('kickoff') ?? '18:00'),
      matchDate: String(form.get('matchDate') ?? TODAY_ISO),
      price,
      score,
      homeLogo: newGameLogos.home || undefined,
      awayLogo: newGameLogos.away || undefined,
      homeColor: '#d94249',
      awayColor: '#d3b34d',
      published: true,
    }
    const { error: gameError } = await supabase.from('games').insert({
      id: newGame.id,
      home: newGame.home,
      away: newGame.away,
      league: newGame.league,
      kickoff: newGame.kickoff,
      match_date: newGame.matchDate ?? TODAY_ISO,
      price: newGame.price,
      home_logo: newGame.homeLogo ?? null,
      away_logo: newGame.awayLogo ?? null,
      home_color: newGame.homeColor,
      away_color: newGame.awayColor,
      published: false,
    })
    if (gameError) {
      setToast(`Could not publish the game: ${gameError.message}`)
      return
    }
    const { error: predictionError } = await supabase.from('predictions').insert({ game_id: newGame.id, score: newGame.score })
    if (predictionError) {
      const { error: cleanupError } = await supabase.from('games').delete().eq('id', newGame.id)
      setToast(`Could not save the prediction: ${predictionError.message}${cleanupError ? ` Game cleanup failed: ${cleanupError.message}` : ''}`)
      return
    }
    const { data, error: publishError } = await supabase.from('games').update({ published: true }).eq('id', newGame.id).select('*').single()
    if (publishError) {
      setToast(`Prediction saved, but the game could not be published: ${publishError.message}`)
      return
    }
    setPredictionScores((current) => ({ ...current, [newGame.id]: newGame.score }))
    setGames((current) => [{ ...gameFromRow(data), score: newGame.score }, ...current])
    setNewGameLogos({ home: '', away: '' })
    setTeamLogoLookup({ home: '', away: '' })
    setNewGameOpen(false)
    setToast('New match published.')
  }

  const updateGame = async (form: FormData) => {
    if (!supabase || !editingGame) return
    const home = String(form.get('home') ?? '').trim()
    const away = String(form.get('away') ?? '').trim()
    const price = Number(form.get('price'))
    const score = String(form.get('score') ?? '').trim()
    if (!home || !away || !score || !Number.isFinite(price) || price <= 0) {
      setToast('Enter both team names, a correct-score prediction and a valid price.')
      return
    }
    const league = String(form.get('league') ?? 'Premier League')
    const updatedGame: Game = {
      ...editingGame,
      home,
      away,
      league: league === 'Other competitions' ? 'Other' : league,
      matchDate: String(form.get('matchDate') ?? editingGame.matchDate ?? TODAY_ISO),
      kickoff: String(form.get('kickoff') ?? editingGame.kickoff),
      price,
      score,
      published: form.get('published') === 'on',
    }
    const { data, error: gameError } = await supabase.from('games').update({
      home: updatedGame.home,
      away: updatedGame.away,
      league: updatedGame.league,
      match_date: updatedGame.matchDate ?? TODAY_ISO,
      kickoff: updatedGame.kickoff,
      price: updatedGame.price,
      home_logo: updatedGame.homeLogo ?? null,
      away_logo: updatedGame.awayLogo ?? null,
      home_color: updatedGame.homeColor,
      away_color: updatedGame.awayColor,
      published: updatedGame.published,
    }).eq('id', editingGame.id).select('*').single()
    if (gameError) {
      setToast(`Could not save the game: ${gameError.message}`)
      return
    }
    const { error: predictionError } = await supabase.from('predictions').upsert({ game_id: editingGame.id, score: updatedGame.score })
    if (predictionError) {
      setToast(`Game details saved, but the prediction could not be updated: ${predictionError.message}`)
      return
    }
    setPredictionScores((current) => ({ ...current, [editingGame.id]: updatedGame.score }))
    setGames((current) => current.map((game) => game.id === editingGame.id ? { ...gameFromRow(data), score: updatedGame.score } : game))
    setEditingGame(null)
    setToast('Match details updated.')
  }

  const toggleGamePublication = async (game: Game) => {
    if (!supabase) return
    const { error: updateError } = await supabase.from('games').update({ published: !game.published }).eq('id', game.id)
    if (updateError) {
      setToast(`Could not update game publication: ${updateError.message}`)
      return
    }
    setGames((current) => current.map((item) => item.id === game.id ? { ...item, published: !item.published } : item))
  }

  const toggleGameArchive = async (game: Game) => {
    if (!supabase) return
    const updated = { archived: !game.archived, published: game.archived ? true : false }
    const { error: updateError } = await supabase.from('games').update(updated).eq('id', game.id)
    if (updateError) {
      setToast(`Could not archive the game: ${updateError.message}`)
      return
    }
    setGames((current) => current.map((item) => item.id === game.id ? { ...item, ...updated } : item))
  }

  const updatePlatformCurrency = async (currency: string) => {
    if (!supabase || !currencyOptions.some((option) => option.code === currency)) return
    const { error: settingsError } = await supabase.from('platform_settings').upsert({ id: 'global', currency })
    if (settingsError) {
      setToast(`Could not update platform currency: ${settingsError.message}`)
      return
    }
    setPlatformSettings({ currency })
  }

  const toggleUserActive = async (member: UserProfile) => {
    if (!supabase) return
    const active = member.active === false
    const { error: profileError } = await supabase.from('profiles').update({ active }).eq('id', member.id)
    if (profileError) {
      setToast(`Could not update the account: ${profileError.message}`)
      return
    }
    setUsers((current) => current.map((item) => item.id === member.id ? { ...item, active } : item))
  }

  const loadTeamLogo = (file: File | undefined, side: 'homeLogo' | 'awayLogo') => {
    if (!file || !editingGame) return
    if (!file.type.startsWith('image/') || file.size > 1024 * 1024) {
      setToast('Choose an image file smaller than 1 MB.')
      return
    }
    const lookupSide = side === 'homeLogo' ? 'home' : 'away'
    logoLookupRequestIds.current[lookupSide] += 1
    const reader = new FileReader()
    reader.onload = () => {
      const logo = reader.result
      if (typeof logo === 'string') {
        setEditingGame((current) => current ? { ...current, [side]: logo } : current)
        setTeamLogoLookup((current) => ({ ...current, [lookupSide]: 'Using uploaded logo.' }))
      }
    }
    reader.onerror = () => setToast('The team logo could not be read.')
    reader.readAsDataURL(file)
  }

  const searchTeamLogo = async (input: HTMLInputElement, side: 'home' | 'away', mode: 'new' | 'edit') => {
    const teamName = input.value.trim()
    if (!teamName) return
    const requestId = ++logoLookupRequestIds.current[side]
    setTeamLogoLookup((current) => ({ ...current, [side]: 'Searching online…' }))

    try {
      const response = await fetch(`https://www.sofascore.com/api/v1/search/all?q=${encodeURIComponent(teamName)}`)
      if (!response.ok) throw new Error(`Logo search returned ${response.status}.`)
      const payload: unknown = await response.json()
      if (!isRecord(payload) || !Array.isArray(payload.results)) throw new Error('Logo search returned an unexpected response.')

      const teams = payload.results.flatMap((item) => {
        if (!isRecord(item) || item.type !== 'team' || !isRecord(item.entity) || !isRecord(item.entity.sport)) return []
        const { id, name, sport } = item.entity
        if (typeof id !== 'number' || typeof name !== 'string' || sport.slug !== 'football') return []
        return [{ id, name }]
      })
      if (requestId !== logoLookupRequestIds.current[side] || input.value.trim() !== teamName) return
      if (teams.length === 0) {
        setTeamLogoLookup((current) => ({ ...current, [side]: 'No match found; publish the game, then upload a logo in Edit.' }))
        return
      }

      const normalize = (value: string) => value.toLocaleLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '')
      const team = teams.find((candidate) => normalize(candidate.name) === normalize(teamName)) ?? teams[0]
      const logoUrl = `https://www.sofascore.com/api/v1/team/${team.id}/image`
      if (mode === 'new') {
        setNewGameLogos((current) => ({ ...current, [side]: logoUrl }))
      } else {
        const logoKey = side === 'home' ? 'homeLogo' : 'awayLogo'
        setEditingGame((current) => current ? { ...current, [logoKey]: logoUrl } : current)
      }
      setTeamLogoLookup((current) => ({ ...current, [side]: `SofaScore found ${team.name}; verify the preview.` }))
    } catch (error) {
      if (requestId !== logoLookupRequestIds.current[side]) return
      const message = error instanceof Error ? error.message : 'Unexpected lookup error.'
      console.error(`Could not find the ${side} team logo online.`, error)
      setTeamLogoLookup((current) => ({ ...current, [side]: 'Search failed; publish the game, then upload a logo in Edit.' }))
      setToast(`Could not search for the ${side} team logo: ${message}`)
    }
  }

  const clearNewTeamLogo = (side: 'home' | 'away') => {
    logoLookupRequestIds.current[side] += 1
    setNewGameLogos((current) => ({ ...current, [side]: '' }))
    setTeamLogoLookup((current) => ({ ...current, [side]: '' }))
  }

  const clearEditedTeamLogo = (side: 'home' | 'away', value: string) => {
    logoLookupRequestIds.current[side] += 1
    const teamKey = side
    const logoKey = side === 'home' ? 'homeLogo' : 'awayLogo'
    setEditingGame((current) => current ? { ...current, [teamKey]: value, [logoKey]: undefined } : current)
    setTeamLogoLookup((current) => ({ ...current, [side]: '' }))
  }

  if (!supabaseConfigured || !supabase) {
    return (
      <main className="supabase-setup">
        <span className="brand-mark"><Zap size={18} fill="currentColor" /></span>
        <span className="section-kicker">SUPABASE CONNECTION REQUIRED</span>
        <h1>Connect Instant Bets to Supabase.</h1>
        <p>Add <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> to <code>.env.local</code>, then restart the development server.</p>
        <p>Never put a Supabase service-role key in the browser app.</p>
      </main>
    )
  }

  return (
    <div className={page === 'admin-auth' ? 'app-shell admin-auth-shell' : 'app-shell'}>
      {page !== 'admin-auth' && <header className="topbar">
        <button className="brand" onClick={() => goTo('home')} aria-label="Instant Bets home">
          <span className="brand-mark"><Zap size={16} fill="currentColor" /></span>
          <span className="brand-name">Instant <span>Bets</span></span>
        </button>
        <nav className={`main-nav ${mobileMenu ? 'nav-open' : ''}`} aria-label="Main navigation">
          <button className={navActive === 'Home' ? 'nav-link active' : 'nav-link'} onClick={() => goTo('home')}>Home</button>
          <button className={navActive === 'Games' ? 'nav-link active' : 'nav-link'} onClick={showGames}>Games <span className="nav-live-dot" /></button>
          <button className={navActive === 'Community' ? 'nav-link active' : 'nav-link'} onClick={() => goTo('community')}>Community</button>
          <button className={navActive === 'How it works' ? 'nav-link active' : 'nav-link'} onClick={() => goTo('how')}>How it works</button>
        </nav>
        <div className="top-actions">
          {user ? (
            <>
              <button className="header-icon cart-icon" aria-label="Open shopping cart" onClick={() => goTo('cart')}><ShoppingCart size={18} /><span>{cart.length}</span></button>
              <button className="profile-chip" onClick={() => goTo(isAdmin ? 'admin' : 'dashboard')}><span className="avatar">{initials(user.name)}</span><span className="profile-name">{user.name.split(' ')[0]}</span><ChevronDown size={14} /></button>
              <button className="header-icon signout-icon" aria-label="Sign out" onClick={signOut}><LogOut size={17} /></button>
            </>
          ) : (
            <>
              <button className="login-link" onClick={() => { setAuthMode('signin'); setError(''); setAuthOpen(true) }}>Sign in</button>
              <button className="button button-green header-join" onClick={() => { setAuthMode('signup'); setError(''); setAuthOpen(true) }}>Create account <ArrowRight size={15} /></button>
            </>
          )}
          <button className="mobile-toggle" aria-label="Toggle navigation" onClick={() => setMobileMenu((open) => !open)}>{mobileMenu ? <X size={20} /> : <Menu size={20} />}</button>
        </div>
      </header>}
      {backendError && <div className="backend-banner" role="alert">{backendError}</div>}
      {isLoading && <div className="backend-loading" role="status">Connecting to Instant Bets…</div>}

      <main>
        {page === 'admin-auth' ? (
          <section className="admin-auth-page">
            <div className="admin-auth-content">
              <button className="brand admin-auth-brand" onClick={() => goTo('home')} aria-label="Return to Instant Bets home">
                <span className="brand-mark"><Zap size={16} fill="currentColor" /></span>
                <span className="brand-name">Instant <span>Bets</span></span>
              </button>
              <div className="auth-modal admin-auth-card">
                <span className="section-kicker">RESTRICTED ADMIN AREA</span>
                <h2>{adminAuthMode === 'signin' ? 'Administrator sign in' : 'Register an administrator'}</h2>
                <p>{adminAuthMode === 'signin' ? 'Sign in with an authorized administrator account to open the Admin Studio.' : 'Create a separate administrator account using the private registration key.'}</p>
                {adminRegistrationNotice && <div className="admin-registration-notice" role="status">{adminRegistrationNotice}</div>}
                <form onSubmit={async (event) => { event.preventDefault(); await handleAdminAuth(new FormData(event.currentTarget)) }}>
                  {adminAuthMode === 'signup' && <label>Full name<input name="name" autoComplete="name" placeholder="Your name" required /></label>}
                  <label>Email address<input name="email" type="email" autoComplete="email" placeholder="you@example.com" required /></label>
                  <label>Password<input name="password" type="password" minLength={6} autoComplete={adminAuthMode === 'signin' ? 'current-password' : 'new-password'} placeholder="At least 6 characters" required /></label>
                  {adminAuthMode === 'signup' && <label>Admin registration key<input name="adminKey" type="password" autoComplete="off" placeholder="Enter your private key" required /></label>}
                  {error && <div className="form-error" role="alert">{error}</div>}
                  <button className="button button-green auth-submit" type="submit" disabled={isAdminSubmitting}>
                    {isAdminSubmitting ? 'Please wait…' : adminAuthMode === 'signin' ? 'Sign in to Admin Studio' : 'Create admin account'} <ArrowRight size={15} />
                  </button>
                </form>
                <div className="auth-switch">
                  {adminAuthMode === 'signin' ? 'Need an administrator account?' : 'Already registered?'}
                  <button onClick={() => { setAdminAuthMode(adminAuthMode === 'signin' ? 'signup' : 'signin'); setError(''); setAdminRegistrationNotice('') }}>
                    {adminAuthMode === 'signin' ? 'Register as admin' : 'Admin sign in'}
                  </button>
                </div>
                <button className="admin-return-link" onClick={() => goTo('home')}>Return to the public site</button>
                <div className="auth-note"><LockKeyhole size={12} /> Registration keys are verified by Supabase and never stored in the browser.</div>
              </div>
            </div>
          </section>
        ) : <>
        {page === 'home' && (
          <>
            <section className="hero-wrap">
              <div className="hero-copy">
                <div className="eyebrow"><span className="eyebrow-line" /> YOUR DAILY FOOTBALL EDGE <span className="eyebrow-date">{formatGameDate()} · MATCHDAY</span></div>
                <h1>Premium football picks,<br /><span>delivered daily.</span></h1>
                <p>Get considered correct-score predictions for the games that matter. Browse the fixtures, save your picks and track every order in one place.</p>
                <div className="hero-buttons">
                  <button className="button button-green" onClick={showGames}>Explore today’s picks <ArrowRight size={16} /></button>
                  <button className="button button-quiet" onClick={() => goTo('how')}><CircleHelp size={16} /> How it works</button>
                </div>
                <div className="hero-proof"><span className="proof-check"><Check size={12} /></span> Curated daily <i /> <span className="proof-check"><Check size={12} /></span> Secure manual checkout <i /> No real bets placed</div>
              </div>
              <div className="hero-visual">
                <div className="hero-orbit orbit-one" />
                <div className="hero-orbit orbit-two" />
                <span className="hero-label"><span className="pulse-dot" /> MATCHDAY INTELLIGENCE</span>
                <img className="hero-player" src={playerIllustration} alt="Footballer in a floodlit stadium" />
                <div className="hero-score-float"><span>{featuredGame ? 'ADMIN-PUBLISHED FIXTURE' : 'MATCHDAY UPDATES'}</span><strong>{featuredGame ? `${featuredGame.home} vs ${featuredGame.away}` : 'Fixtures coming soon'}</strong><small>{featuredGame ? `${featuredGame.league} · ${formatMoney(featuredGame.price)}` : 'Games and prices are set by the admin'}</small></div>
                <div className="hero-side-note"><TrendingUp size={15} /> Built around the details</div>
              </div>
            </section>

            <section className="trust-strip">
              <div><span className="trust-icon"><ShieldCheck size={17} /></span><span><strong>Account-first access</strong><small>Your purchases, always yours</small></span></div>
              <div><span className="trust-icon"><Ticket size={17} /></span><span><strong>One tidy matchday slip</strong><small>Bring multiple picks together</small></span></div>
              <div><span className="trust-icon"><MessageCircle size={17} /></span><span><strong>Human payment checks</strong><small>Every order confirmed manually</small></span></div>
              <div><span className="trust-icon"><LockKeyhole size={17} /></span><span><strong>Live only</strong><small>No sportsbook connection</small></span></div>
            </section>

            <section className="content-grid" id="daily-games">
              <div className="games-column">
                <div className="section-heading">
                  <div><span className="section-kicker">{TODAY_LABEL} · MATCHDAY</span><h2>Today’s fixtures <span className="fixture-count">{visibleGames.length.toString().padStart(2, '0')}</span></h2><p>Considered correct-score predictions, selected by our team.</p></div>
                  <button className="text-button" onClick={() => goTo('how')}>How we pick <ArrowRight size={14} /></button>
                </div>
                <div className="game-controls">
                  <div className="league-tabs">
                    {leagues.map((league) => <button key={league} className={leagueFilter === league ? 'league-tab selected' : 'league-tab'} onClick={() => setLeagueFilter(league)}>{league === 'All competitions' ? 'All fixtures' : league === 'Other' ? 'Other competitions' : league}</button>)}
                  </div>
                  <label className="search-field"><Search size={15} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Find a team" aria-label="Find a team" /><button aria-label="Show filters" onClick={() => setLeagueFilter('All competitions')}><Filter size={15} /></button></label>
                </div>
                <div className="match-list">
                  {visibleGames.length > 0 ? visibleGames.map((game, index) => {
                    const selected = cart.includes(game.id)
                    return <article className="match-card" key={game.id}>
                      <div className="match-index">{String(index + 1).padStart(2, '0')}</div>
                      <div className="match-league"><span className="league-dot" />{game.league}<span className="match-kickoff"><CalendarDays size={11} /> {formatGameDate(game.matchDate)} <Clock3 size={11} /> {game.kickoff}</span></div>
                      <div className="match-teams">
                        <div className="team-line"><span className="team-crest" style={{ '--team-color': game.homeColor } as CSSProperties}>{game.homeLogo ? <img src={game.homeLogo} alt="" /> : initials(game.home)}</span><strong>{game.home}</strong></div>
                        <div className="team-line"><span className="team-crest" style={{ '--team-color': game.awayColor } as CSSProperties}>{game.awayLogo ? <img src={game.awayLogo} alt="" /> : initials(game.away)}</span><strong>{game.away}</strong></div>
                      </div>
                      <div className="prediction-block"><span>CORRECT SCORE</span><strong>Locked</strong></div>
                      <div className="match-buy"><span className="match-price">{formatMoney(game.price)}</span><button className={selected ? 'add-button added' : 'add-button'} onClick={() => selected ? setCart((current) => current.filter((id) => id !== game.id)) : addToCart(game.id)} aria-label={selected ? `Remove ${game.home} prediction` : `Add ${game.home} prediction to cart`}>{selected ? <Check size={16} /> : <Plus size={16} />}{selected ? 'Added' : 'Add pick'}</button></div>
                    </article>
                  }) : <div className="empty-state"><Search size={22} /><strong>{games.some((game) => game.published && !isGameArchived(game)) ? 'No fixtures found' : 'No games published yet'}</strong><span>{games.some((game) => game.published && !isGameArchived(game)) ? 'Try a different team or competition.' : 'The administrator will add games, predictions and prices here.'}</span></div>}
                </div>
                {visibleGames.length > 0 && <button className="load-more" onClick={() => setLeagueFilter('All competitions')}>You’re all caught up <CheckCircle2 size={15} /></button>}
              </div>
              <aside className="side-column">
                <div className="slip-card">
                  <div className="slip-head"><div className="slip-icon"><Ticket size={17} /></div><div><h3>Your matchday slip</h3><span>{cart.length} {cart.length === 1 ? 'selection' : 'selections'}</span></div><span className="slip-live-dot" /></div>
                  {cartGames.length ? <div className="slip-selections">
                    {cartGames.map((game) => <div className="slip-row" key={game.id}><div><strong>{game.home} <span>v</span> {game.away}</strong><small>Prediction unlocks after payment verification</small></div><div><strong>{formatMoney(game.price)}</strong><button className="icon-remove" onClick={() => setCart((current) => current.filter((id) => id !== game.id))} aria-label={`Remove ${game.home}`}><X size={13} /></button></div></div>)}
                    <div className="slip-total"><span>Total</span><strong>{formatMoney(cartTotal)}</strong></div>
                    <button className="button button-green slip-checkout" onClick={() => goTo('cart')}>Review & checkout <ArrowRight size={15} /></button>
                  </div> : <div className="slip-empty"><span className="empty-ticket"><Ticket size={20} /></span><strong>Your slip is waiting</strong><p>Add a prediction from today’s fixtures to get started.</p></div>}
                  <div className="slip-foot"><LockKeyhole size={12} /> Private to your account</div>
                </div>
                <div className="community-card">
                  <div className="community-card-top"><div className="community-mark"><MessageCircle size={17} /></div><span className="verified"><Check size={10} /> VERIFIED ADMIN</span></div>
                  <h3>From the touchline</h3>
                  <p>{announcements.find((item) => item.pinned)?.text ?? announcements[0]?.text}</p>
                  <div className="community-card-foot"><span>Instant Bets team</span><button onClick={() => goTo('community')}>View updates <ArrowRight size={13} /></button></div>
                </div>
                <div className="safe-note"><ShieldCheck size={16} /><p><strong>A note on play</strong><br />This is a prediction service and booking Live. We never place real bets.</p></div>
              </aside>
            </section>

            <section className="bottom-cta"><div className="cta-mark"><Sparkles size={19} /></div><div><span>YOUR MATCHDAY, YOUR CALL</span><h2>Good reads start with good habits.</h2><p>Explore the process before you make your first selection.</p></div><button className="button button-outline" onClick={() => goTo('how')}>See how it works <ArrowRight size={15} /></button></section>
          </>
        )}

        {page === 'how' && <section className="page-section how-page">
          <div className="page-intro"><span className="section-kicker">SIMPLE BY DESIGN</span><h1>A clearer way to<br /><span>follow the game.</span></h1><p>Instant Bets brings considered correct-score predictions, simple checkout and a live booking experience together — without placing real bets.</p></div>
          <div className="steps-grid">{[
            ['01', 'Browse the fixtures', 'Explore admin-published matches and prices. Filter by competition and build a shortlist. Correct scores stay private until payment is verified.'],
            ['02', 'Choose your picks', 'Add one prediction or build a multi-match order. You’ll always see each price and the total before checkout.'],
            ['03', 'Checkout manually', 'Create an account, review your order and contact the admin on Telegram. Your order stays pending until payment is manually verified.'],
            ['04', 'Book with your reference', 'After an administrator confirms payment, enter the order reference from My Orders to create a live booking for those games.'],
          ].map(([number, title, copy]) => <article className="step-card" key={number}><span className="step-number">{number}</span><div className="step-icon">{number === '01' ? <Search size={20} /> : number === '02' ? <ShoppingBag size={20} /> : number === '03' ? <CreditCard size={20} /> : <Ticket size={20} />}</div><h3>{title}</h3><p>{copy}</p></article>)}</div>
          <div className="disclaimer-panel"><ShieldCheck size={20} /><div><strong>Booking references do not place real bets</strong><p>Instant Bets does not connect to a sportsbook or place wagers. A booking reference confirms only that a live slip was created on this platform.</p></div></div>
          <button className="button button-green" onClick={() => goTo('home')}>Browse today’s games <ArrowRight size={15} /></button>
        </section>}

        {page === 'community' && <section className="page-section community-page">
          <div className="community-intro"><div><span className="section-kicker">THE TOUCHLINE</span><h1>Community <span className="online-indicator" /></h1><p>Official updates from the Instant Bets team.</p></div><span className="read-only-pill"><LockKeyhole size={13} /> Read-only channel</span></div>
          <div className="channel-banner"><div className="channel-avatar"><span className="brand-mark"><Zap size={16} fill="currentColor" /></span></div><div><strong>Instant Bets · Official</strong><span><Check size={11} /> Verified administrator <i /> {announcements.length} updates</span></div></div>
          <div className="announcement-feed">{[...announcements].sort((a, b) => Number(b.pinned) - Number(a.pinned)).map((announcement) => <article className="announcement" key={announcement.id}><div className="announcement-avatar">IB</div><div className="announcement-content"><div className="announcement-meta"><strong>Instant Bets <span className="verified-tick"><Check size={9} /></span></strong><time>{formatAnnouncementDate(announcement.createdAt)}</time>{announcement.pinned && <span className="pin-tag"><Pin size={11} /> Pinned</span>}</div><p>{announcement.text}</p>{announcement.image && <img className="announcement-image" src={announcement.image} alt="Administrator update" />}<div className="announcement-bottom"><ShieldCheck size={12} /> Official update</div></div></article>)}</div>
          <div className="read-only-foot"><LockKeyhole size={13} /> This channel is published by administrators. Replies and messages are disabled.</div>
        </section>}

        {page === 'cart' && <section className="page-section checkout-page">
          <div className="page-title-row"><div><span className="section-kicker">YOUR SELECTIONS</span><h1>Shopping cart</h1><p>Review your picks before creating an order.</p></div><button className="text-button" onClick={() => goTo('home')}><ChevronLeft size={15} /> Back to fixtures</button></div>
          <div className="checkout-layout"><div className="cart-list-card"><div className="table-heading"><strong>Selected predictions</strong><span>{cartGames.length} items</span></div>
            {cartGames.length ? cartGames.map((game) => <div className="cart-line" key={game.id}><div className="cart-match-date"><CalendarDays size={14} /><span>{formatGameDate(game.matchDate)}</span><small>{game.kickoff}</small></div><div className="cart-match-teams"><strong>{game.home} <span>vs</span> {game.away}</strong><small>{game.league} <i /> Correct score unlocks after payment</small></div><strong className="cart-line-price">{formatMoney(game.price)}</strong><button className="icon-remove" onClick={() => setCart((current) => current.filter((id) => id !== game.id))} aria-label="Remove item"><Trash2 size={15} /></button></div>) : <div className="empty-cart"><ShoppingCart size={26} /><h3>Your cart is empty</h3><p>Pick a match from today’s fixtures to get started.</p><button className="button button-green" onClick={() => goTo('home')}>Browse fixtures <ArrowRight size={14} /></button></div>}
            <div className="cart-security"><LockKeyhole size={14} /><span>Predictions are assigned and visible after payment verification.</span></div>
          </div>
          <aside className="order-summary"><span className="section-kicker">ORDER SUMMARY</span><h3>Almost matchday</h3><div className="summary-row"><span>Predictions</span><span>{cartGames.length}</span></div><div className="summary-row"><span>Subtotal</span><span>{formatMoney(cartTotal)}</span></div><div className="summary-row"><span>Service fee</span><span className="included">Included</span></div><div className="summary-total"><span>Total</span><strong>{formatMoney(cartTotal)}</strong></div><button className="button button-green summary-checkout" disabled={!cartGames.length} onClick={() => { if (!user) { setAuthOpen(true); return } placeOrder() }}>Continue to checkout <ArrowRight size={15} /></button><div className="checkout-customer"><strong>Customer information</strong><span>{user?.name ?? 'Account required'}</span><small>{user?.email}</small>{user?.telegram && <small>{user.telegram}</small>}<button onClick={() => { setDashboardTab('Profile Settings'); setPage('dashboard') }}>Manage profile details</button></div><div className="manual-payment"><ShieldCheck size={15} /><p><strong>Manual payment, clear process</strong><br />No card details are collected. Payment is confirmed by an administrator on Telegram.</p></div></aside></div>
        </section>}

        {page === 'dashboard' && user && <section className="dashboard-layout">
          <aside className="dashboard-sidebar"><div className="dashboard-user"><span className="avatar avatar-large">{initials(user.name)}</span><span><strong>{user.name}</strong><small>Member account</small></span></div><span className="sidebar-label">YOUR SPACE</span>
            {['Overview', 'My Orders', 'My Bookings', 'My Predictions', 'Community', 'Profile Settings'].map((tab) => <button key={tab} className={dashboardTab === tab ? 'dashboard-nav-item selected' : 'dashboard-nav-item'} onClick={() => tab === 'Community' ? goTo('community') : setDashboardTab(tab)}>{tab === 'Overview' ? <LayoutDashboard size={16} /> : tab === 'My Orders' ? <ShoppingBag size={16} /> : tab === 'My Bookings' ? <Ticket size={16} /> : tab === 'My Predictions' ? <Trophy size={16} /> : tab === 'Community' ? <MessageCircle size={16} /> : <Settings size={16} />}{tab}<ChevronRight size={14} className="dashboard-chevron" /></button>)}
            <button className="dashboard-back" onClick={() => goTo('home')}><ArrowRight size={15} /> Browse today’s fixtures</button>
          </aside>
          <div className="dashboard-main">
            <div className="dashboard-heading"><div><span className="section-kicker">YOUR INSTANT BETS</span><h1>{dashboardTab === 'Overview' ? `Welcome back, ${user.name.split(' ')[0]}` : dashboardTab}</h1><p>{dashboardTab === 'Overview' ? 'A quick look at your matchday activity.' : 'Your account, all in one place.'}</p></div><button className="header-icon dashboard-bell" aria-label="Community updates" onClick={() => goTo('community')}><Bell size={17} /><span /></button></div>
            {dashboardTab === 'Overview' && <>
              <div className="dashboard-stats"><StatCard icon={<ShoppingBag size={17} />} label="Total orders" value={myOrders.length.toString().padStart(2, '0')} detail="Across your account" /><StatCard icon={<Ticket size={17} />} label="Active bookings" value={myBookings.filter((booking) => booking.status.startsWith('Active')).length.toString().padStart(2, '0')} detail="live slips" /><StatCard icon={<Trophy size={17} />} label="Predictions unlocked" value={purchasedGames.length.toString().padStart(2, '0')} detail="Paid & verified" /></div>
              <div className="dashboard-panels"><div className="dashboard-panel"><div className="panel-title"><div><h3>Recent orders</h3><p>Your latest purchase activity</p></div><button className="text-button" onClick={() => setDashboardTab('My Orders')}>View all <ArrowRight size={13} /></button></div>{myOrders.length ? myOrders.slice(0, 3).map((order) => <OrderRow key={order.id} order={order} games={games} />) : <div className="panel-empty"><ShoppingBag size={22} /><span>Your order history will appear here.</span><button className="text-button" onClick={() => goTo('home')}>Explore picks <ArrowRight size={13} /></button></div>}</div>
              <div className="dashboard-panel updates-panel"><div className="panel-title"><div><h3>Latest from the team</h3><p>Official matchday updates</p></div><button className="text-button" onClick={() => goTo('community')}>Community <ArrowRight size={13} /></button></div>{announcements.slice(0, 2).map((announcement) => <div className="mini-announcement" key={announcement.id}><span className="mini-dot" /><div><strong>{announcement.pinned ? 'Pinned update' : 'Instant Bets team'}</strong><p>{announcement.text}</p><small>{announcement.createdAt}</small></div></div>)}</div></div>
            </>}
            {dashboardTab === 'My Orders' && <div className="dashboard-panel full-panel"><div className="panel-title"><div><h3>Order history</h3><p>Use a reference after your payment has been confirmed.</p></div></div>{myOrders.length ? myOrders.map((order) => <OrderRow key={order.id} order={order} games={games} expanded onBookWithReference={(reference) => { setBookingOrderReference(reference); setDashboardTab('My Bookings') }} isBooked={myBookings.some((booking) => booking.orderId === order.id)} />) : <div className="panel-empty"><ShoppingBag size={22} /><span>No orders yet.</span><button className="text-button" onClick={() => goTo('home')}>Browse predictions <ArrowRight size={13} /></button></div>}</div>}
            {dashboardTab === 'My Bookings' && <div className="dashboard-panel full-panel"><div className="panel-title"><div><h3>Booking slips</h3><p>Use the order reference for a confirmed payment. </p></div></div>
              <form className="booking-reference-form" onSubmit={(event) => { event.preventDefault(); void createBookingFromOrderReference() }}>
                <label htmlFor="booking-order-reference">Confirmed order reference</label>
                <div><input id="booking-order-reference" value={bookingOrderReference} onChange={(event) => setBookingOrderReference(event.target.value)} placeholder="Enter the reference shown in My Orders" autoComplete="off" /><button className="button button-green" type="submit" disabled={!bookingOrderReference.trim() || isCreatingBooking}>{isCreatingBooking ? 'Creating…' : 'Book this order'} <ArrowRight size={14} /></button></div>
              </form>
              {confirmedOrdersToBook.length > 0 && <div className="booking-ready-orders"><strong>Confirmed orders ready to book</strong>{confirmedOrdersToBook.map((order) => <div key={order.id}><span><b>#{order.id}</b><small>{order.gameIds.length} {order.gameIds.length === 1 ? 'game' : 'games'} · {order.status}</small></span><button className="text-button" onClick={() => setBookingOrderReference(order.id)}>Use reference <ArrowRight size={13} /></button></div>)}</div>}
              {myBookings.length ? myBookings.map((booking) => <BookingRow key={booking.id} booking={booking} games={games} predictionScores={predictionScores} />) : <div className="panel-empty"><Ticket size={22} /><span>No live bookings yet. Confirmed order references will appear here after payment is verified.</span></div>}
            </div>}
            {dashboardTab === 'My Predictions' && <div className="dashboard-panel full-panel"><div className="panel-title"><div><h3>Your predictions</h3><p>Only predictions from verified orders are unlocked.</p></div><span className="pred-count">{purchasedGames.length} unlocked</span></div>{purchasedGames.length ? <><div className="prediction-table">{purchasedGames.map((game) => <div className="prediction-item" key={game.id}><div><strong>{game.home} <span>vs</span> {game.away}</strong><small>{game.league} · {game.kickoff}</small></div><span className="score-pill">{game.score}</span></div>)}</div><div className="booking-action"><span><Ticket size={15} /> Book all games from a confirmed order using its reference.</span><button className="button button-green" onClick={() => setDashboardTab('My Bookings')}>Go to bookings <ArrowRight size={14} /></button></div></> : <div className="panel-empty"><LockKeyhole size={22} /><span>Predictions will unlock when an administrator verifies your payment.</span><button className="text-button" onClick={() => setDashboardTab('My Orders')}>View my orders <ArrowRight size={13} /></button></div>}</div>}
            {dashboardTab === 'Profile Settings' && activeProfileDraft && <div className="dashboard-panel profile-panel"><div className="panel-title"><div><h3>Your details</h3><p>Keep your account and Telegram contact up to date.</p></div></div><form onSubmit={(event) => { event.preventDefault(); saveProfile() }}><label>Full name<input value={activeProfileDraft.name} onChange={(event) => setProfileDraft({ ...activeProfileDraft, name: event.target.value })} /></label><label>Email address<input value={user.email} disabled /></label><label>Telegram username<input value={activeProfileDraft.telegram} onChange={(event) => setProfileDraft({ ...activeProfileDraft, telegram: event.target.value })} placeholder="@yourusername" /></label>            <div className="profile-password-note"><LockKeyhole size={15} /><span>Password changes are managed through the secure password reset flow.</span></div><button className="button button-green" type="submit">Save changes <Check size={15} /></button></form></div>}
          </div>
        </section>}

        {page === 'admin' && isAdmin && <section className="admin-layout">
          <aside className="admin-sidebar"><div className="admin-brand"><span className="admin-brand-icon"><ShieldCheck size={18} /></span><span><strong>Studio</strong><small>ADMINISTRATOR</small></span></div><span className="sidebar-label">WORKSPACE</span>
            {['Overview', 'Games', 'Orders', 'Bookings', 'Users', 'Community', 'Settings'].map((tab) => <button key={tab} className={adminTab === tab ? 'dashboard-nav-item selected' : 'dashboard-nav-item'} onClick={() => setAdminTab(tab)}>{tab === 'Overview' ? <LayoutDashboard size={16} /> : tab === 'Games' ? <Trophy size={16} /> : tab === 'Orders' ? <ShoppingBag size={16} /> : tab === 'Bookings' ? <Ticket size={16} /> : tab === 'Users' ? <Users size={16} /> : tab === 'Community' ? <MessageCircle size={16} /> : <Settings size={16} />}{tab}<ChevronRight size={14} className="dashboard-chevron" /></button>)}
            <div className="admin-sidebar-foot"><span className="avatar">{initials(user.name)}</span><span><strong>{user.name}</strong><small>Administrator</small></span><button aria-label="Sign out" onClick={signOut}><LogOut size={15} /></button></div>
          </aside>
          <div className="admin-main">
            <div className="admin-heading"><div><span className="section-kicker">CONTROL CENTRE</span><h1>{adminTab}</h1><p>Manage your platform and matchday content.</p></div><span className="admin-status"><span /> SYSTEM OPERATIONAL</span></div>
            {adminTab === 'Overview' && <>
              <div className="admin-stat-grid">
                <StatCard icon={<Users size={17} />} label="Registered users" value={users.filter((item) => item.role === 'user').length.toString().padStart(2, '0')} detail="Platform accounts" />
                <StatCard icon={<ShoppingBag size={17} />} label="Total orders" value={orders.length.toString().padStart(2, '0')} detail="All-time orders" />
                <StatCard icon={<TrendingUp size={17} />} label="Recorded revenue" value={formatMoney(recordedRevenue)} detail={`Verified payments · ${activeCurrency}`} />
                <StatCard icon={<Clock3 size={17} />} label="Pending payments" value={orders.filter((order) => order.status === 'Pending Payment').length.toString().padStart(2, '0')} detail="Awaiting review" />
              </div>
              <div className="admin-overview-grid">
                <div className="dashboard-panel">
                  <div className="panel-title"><div><h3>Payment queue</h3><p>Orders awaiting manual verification</p></div><button className="text-button" onClick={() => setAdminTab('Orders')}>All orders <ArrowRight size={13} /></button></div>
                  {orders.filter((order) => order.status === 'Pending Payment').slice(0, 4).map((order) => <OrderRow key={order.id} order={order} games={games} admin onStatusChange={updateOrder} />)}
                  {!orders.some((order) => order.status === 'Pending Payment') && <div className="panel-empty"><CheckCircle2 size={22} /><span>No pending payments to review.</span></div>}
                </div>
                <div className="dashboard-panel admin-quick">
                  <div className="panel-title"><div><h3>Matchday at a glance</h3><p>Today’s platform activity</p></div><span className="live-tag"><span /> LIVE</span></div>
                  <div className="quick-metric"><span>Published games</span><strong>{games.filter((game) => game.published && !isGameArchived(game)).length}</strong></div>
                  <div className="quick-metric"><span>Total bookings</span><strong>{bookings.length}</strong></div>
                  <div className="quick-metric"><span>Community posts</span><strong>{announcements.length}</strong></div>
                  <button className="button button-outline full-width" onClick={() => { setAdminTab('Games'); setNewGameOpen(true) }}><Plus size={14} /> Add a new game</button>
                </div>
              </div>
            </>}
            {adminTab === 'Games' && (
              <div className="dashboard-panel admin-table-panel">
                <div className="panel-title">
                  <div><h3>Daily games</h3><p>Add and publish fixtures. All prices use {activeCurrency}.</p></div>
                  <button className="button button-green" onClick={() => { logoLookupRequestIds.current.home += 1; logoLookupRequestIds.current.away += 1; setNewGameLogos({ home: '', away: '' }); setTeamLogoLookup({ home: '', away: '' }); setNewGameOpen((open) => !open) }}><Plus size={14} /> Add game</button>
                </div>
                {newGameOpen && (
                  <form className="quick-add-form" onSubmit={(event) => { event.preventDefault(); addGame(new FormData(event.currentTarget)) }}>
                    <input name="home" placeholder="Home team" onChange={() => clearNewTeamLogo('home')} onBlur={(event) => void searchTeamLogo(event.currentTarget, 'home', 'new')} required />
                    <input name="away" placeholder="Away team" onChange={() => clearNewTeamLogo('away')} onBlur={(event) => void searchTeamLogo(event.currentTarget, 'away', 'new')} required />
                    <select name="league">{leagues.slice(1).map((league) => <option key={league}>{league === 'Other' ? 'Other competitions' : league}</option>)}</select>
                    <input name="matchDate" type="date" defaultValue={TODAY_ISO} required />
                    <input name="kickoff" type="time" defaultValue="18:00" required />
                    <input name="score" placeholder="Score e.g. 2–1" required />
                    <input name="price" type="number" step="0.01" min="0.01" placeholder={`Price (${activeCurrency})`} aria-label={`Price in ${activeCurrency}`} required />
                    <div className="quick-team-logos" aria-live="polite">
                      <div>{newGameLogos.home && <img src={newGameLogos.home} alt="Home team badge preview" />}<span>Home badge<small>{teamLogoLookup.home || 'Searches when you leave the team name field'}</small></span></div>
                      <div>{newGameLogos.away && <img src={newGameLogos.away} alt="Away team badge preview" />}<span>Away badge<small>{teamLogoLookup.away || 'Searches when you leave the team name field'}</small></span></div>
                    </div>
                    <button className="button button-green" type="submit" disabled={teamLogoLookup.home === 'Searching online…' || teamLogoLookup.away === 'Searching online…'}>Publish match</button>
                  </form>
                )}
                <div className="admin-game-list">
                  {games.length === 0 && <div className="panel-empty"><Trophy size={22} /><span>No games yet. Add a fixture with its prediction and price.</span></div>}
                  {games.map((game) => (
                    <div className="admin-game-row" key={game.id}>
                      <div className="admin-game-teams"><strong>{game.home} <span>v</span> {game.away}</strong><small>{game.league} · {game.matchDate ?? TODAY_ISO} · {game.kickoff}</small></div>
                      <span className="score-pill">{game.score}</span>
                      <span className="admin-price">{formatMoney(game.price)}</span>
                      <button className={game.published && !isGameArchived(game) ? 'published-label' : 'unpublished-label'} disabled={isGameArchived(game)} onClick={() => void toggleGamePublication(game)}>{isGameArchived(game) ? 'Archived' : game.published ? 'Published' : 'Hidden'}</button>
                      <button className="icon-remove" aria-label="Edit game" onClick={() => { setTeamLogoLookup({ home: '', away: '' }); setEditingGame(game) }}><Pencil size={14} /></button>
                      <button className="icon-remove" aria-label={game.archived ? 'Restore archived game' : 'Archive game'} onClick={() => void toggleGameArchive(game)}><Archive size={14} /></button>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {adminTab === 'Orders' && <div className="dashboard-panel admin-table-panel"><div className="panel-title"><div><h3>All orders</h3><p>Review customer information and payment status.</p></div><span className="pred-count">{orders.length} total</span></div>{orders.length ? orders.map((order) => <OrderRow key={order.id} order={order} games={games} admin expanded onStatusChange={updateOrder} customer={users.find((item) => item.id === order.userId)} />) : <div className="panel-empty"><ShoppingBag size={22} /><span>Orders from customers will appear here.</span></div>}</div>}
            {adminTab === 'Bookings' && <div className="dashboard-panel admin-table-panel"><div className="panel-title"><div><h3>Booking Lives</h3><p>Search and manage reference statuses.</p></div><label className="search-field admin-search"><Search size={14} /><input placeholder="Search reference or user" value={adminSearch} onChange={(event) => setAdminSearch(event.target.value)} /></label></div>{bookings.filter((booking) => `${booking.id} ${users.find((item) => item.id === booking.userId)?.name ?? ''}`.toLowerCase().includes(adminSearch.toLowerCase())).map((booking) => <BookingRow key={booking.id} booking={booking} games={games} predictionScores={predictionScores} admin onStatusChange={updateBooking} customer={users.find((item) => item.id === booking.userId)} />)}</div>}
            {adminTab === 'Users' && <div className="dashboard-panel admin-table-panel"><div className="panel-title"><div><h3>Registered users</h3><p>Account directory and activity at a glance.</p></div><label className="search-field admin-search"><Search size={14} /><input placeholder="Search name or email" value={adminSearch} onChange={(event) => setAdminSearch(event.target.value)} /></label></div>{users.filter((item) => item.role === 'user' && `${item.name} ${item.email}`.toLowerCase().includes(adminSearch.toLowerCase())).map((member) => <div className="user-admin-row" key={member.id}><span className="avatar">{initials(member.name)}</span><div><strong>{member.name}</strong><small>{member.email}{member.telegram && ` · ${member.telegram}`}</small></div><span className="member-count">{orders.filter((order) => order.userId === member.id).length} orders</span><button className={member.active === false ? 'user-active suspended' : 'user-active'} onClick={() => void toggleUserActive(member)}><i /> {member.active === false ? 'Suspended' : 'Active'}</button></div>)}</div>}
            {adminTab === 'Community' && <div className="admin-community-layout"><div className="dashboard-panel announcement-compose"><div className="panel-title"><div><h3>{editingAnnouncementId ? 'Edit update' : 'Publish an update'}</h3><p>Posts are visible to every visitor.</p></div></div><textarea value={newAnnouncement} onChange={(event) => setNewAnnouncement(event.target.value)} placeholder="Share a matchday update..." rows={5} /><label className="upload-field">Attach an image<input type="file" accept="image/*" onChange={(event) => { const file = event.target.files?.[0]; if (!file) return; if (file.size > 1024 * 1024) { setToast('Choose an image smaller than 1 MB.'); event.target.value = ''; return } const reader = new FileReader(); reader.onload = () => { if (typeof reader.result === 'string') setAnnouncementImage(reader.result) }; reader.onerror = () => setToast('The image could not be read. Please choose another file.'); reader.readAsDataURL(file) }} /></label>{announcementImage && <div className="image-preview"><img src={announcementImage} alt="Announcement preview" /><button className="icon-remove" onClick={() => setAnnouncementImage('')} aria-label="Remove image"><X size={14} /></button></div>}<button className="button button-green" disabled={!newAnnouncement.trim()} onClick={() => void createAnnouncement()}><Send size={14} /> {editingAnnouncementId ? 'Save update' : 'Publish update'}</button>{editingAnnouncementId && <button className="cancel-edit" onClick={() => { setEditingAnnouncementId(null); setNewAnnouncement(''); setAnnouncementImage('') }}>Cancel edit</button>}<div className="read-only-foot"><LockKeyhole size={13} /> Community is read-only for members.</div></div><div className="dashboard-panel"><div className="panel-title"><div><h3>Published updates</h3><p>{announcements.length} in the channel</p></div></div>{announcements.map((announcement) => <div className="admin-announcement-row" key={announcement.id}><div><small>{formatAnnouncementDate(announcement.createdAt)}</small><p>{announcement.text}</p></div><button className="pin-button" onClick={() => { setEditingAnnouncementId(announcement.id); setNewAnnouncement(announcement.text); setAnnouncementImage(announcement.image ?? '') }} aria-label="Edit announcement"><Pencil size={14} /></button><button className={announcement.pinned ? 'pin-button pinned' : 'pin-button'} onClick={() => void toggleAnnouncementPin(announcement)} aria-label={announcement.pinned ? 'Unpin announcement' : 'Pin announcement'}><Pin size={14} /></button><button className="icon-remove" onClick={() => void deleteAnnouncement(announcement.id)} aria-label="Delete announcement"><Trash2 size={14} /></button></div>)}</div></div>}
            {adminTab === 'Settings' && (
              <div className="dashboard-panel profile-panel">
                <div className="panel-title"><div><h3>Platform settings</h3><p>Operational details for your Instant Bets instance.</p></div></div>
                <label className="settings-line currency-setting">
                  <span><strong>Game price currency</strong><small>Applies to all current and future game prices.</small></span>
                  <select className="currency-select" value={activeCurrency} onChange={(event) => void updatePlatformCurrency(event.target.value)}>
                    {currencyOptions.map((option) => <option key={option.code} value={option.code}>{option.code} · {option.name}</option>)}
                  </select>
                </label>
                <div className="settings-line"><div><strong>Manual payment contact</strong><small>Telegram is the only customer communication channel.</small></div><span className="setting-value">@instantbuilds_support</span></div>
                <div className="settings-line"><div><strong>Prediction access</strong><small>Unlocked after an administrator marks an order as paid.</small></div><span className="setting-value">Manual review</span></div>
                <div className="settings-line"><div><strong>Booking mode</strong><small>Bookings are reference-only Lives; no bets are placed.</small></div><span className="setting-value">Live only</span></div>
                <div className="settings-warning"><ShieldCheck size={15} /><span>Supabase protects account data and prediction access with row-level security.</span></div>
              </div>
            )}
          </div>
        </section>}
        </>}
      </main>

      {page !== 'admin-auth' && <footer className="site-footer"><button className="footer-brand" onClick={() => goTo('home')}><span className="brand-mark"><Zap size={16} fill="currentColor" /></span><span className="brand-name">Instant <span>Bets</span></span></button><span>Premium football picks, delivered daily.</span><div><button onClick={() => goTo('how')}>How it works</button><button onClick={() => goTo('community')}>Community</button><button onClick={openAdminPage}>Admin access</button><span>© 2026 Instant Bets</span></div></footer>}

      {editingGame && (
        <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setEditingGame(null) }}>
          <div className="auth-modal game-editor">
            <button className="modal-close" aria-label="Close game editor" onClick={() => setEditingGame(null)}><X size={17} /></button>
            <span className="section-kicker">MATCHDAY MANAGEMENT</span><h2>Edit fixture</h2><p>Update the match details and correct-score selection.</p>
            <form onSubmit={(event) => { event.preventDefault(); updateGame(new FormData(event.currentTarget)) }}>
              <div className="game-editor-grid">
                <label>Home team<input name="home" value={editingGame.home} onChange={(event) => clearEditedTeamLogo('home', event.target.value)} onBlur={(event) => void searchTeamLogo(event.currentTarget, 'home', 'edit')} required /></label>
                <label>Away team<input name="away" value={editingGame.away} onChange={(event) => clearEditedTeamLogo('away', event.target.value)} onBlur={(event) => void searchTeamLogo(event.currentTarget, 'away', 'edit')} required /></label>
                <label>Competition<select name="league" defaultValue={editingGame.league === 'Other' ? 'Other competitions' : editingGame.league}>{leagues.slice(1).map((league) => <option key={league}>{league === 'Other' ? 'Other competitions' : league}</option>)}</select></label>
                <label>Match date<input name="matchDate" type="date" defaultValue={editingGame.matchDate ?? TODAY_ISO} required /></label>
                <label>Kickoff<input name="kickoff" type="time" defaultValue={editingGame.kickoff} required /></label>
                <label>Correct score<input name="score" defaultValue={editingGame.score} required /><small>Changes update the score shown to customers who bought this game.</small></label>
                <label>Price ({activeCurrency})<input name="price" type="number" step="0.01" min="0.01" defaultValue={editingGame.price} required /></label>
              </div>
              <div className="game-logo-inputs">
                <label>Home team logo<input type="file" accept="image/*" onChange={(event) => loadTeamLogo(event.target.files?.[0], 'homeLogo')} />{editingGame.homeLogo && <img src={editingGame.homeLogo} alt="Home logo preview" />}<small>{teamLogoLookup.home || 'Search starts when you leave the team name field.'}</small></label>
                <label>Away team logo<input type="file" accept="image/*" onChange={(event) => loadTeamLogo(event.target.files?.[0], 'awayLogo')} />{editingGame.awayLogo && <img src={editingGame.awayLogo} alt="Away logo preview" />}<small>{teamLogoLookup.away || 'Search starts when you leave the team name field.'}</small></label>
              </div>
              <label className="publish-toggle"><input name="published" type="checkbox" defaultChecked={editingGame.published && !isGameArchived(editingGame)} /> Publish this game to the fixtures page</label>
              <button className="button button-green auth-submit" type="submit" disabled={teamLogoLookup.home === 'Searching online…' || teamLogoLookup.away === 'Searching online…'}>Save fixture <Check size={15} /></button>
            </form>
          </div>
        </div>
      )}
      {authOpen && (
        <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setAuthOpen(false) }}>
          <div className="auth-modal">
            <button className="modal-close" aria-label="Close" onClick={() => setAuthOpen(false)}><X size={17} /></button>
            <div className="auth-logo"><span className="brand-mark"><Zap size={16} fill="currentColor" /></span></div>
            <span className="section-kicker">{authMode === 'signin' ? 'WELCOME BACK' : authMode === 'signup' ? 'JOIN THE COMMUNITY' : 'ACCOUNT RECOVERY'}</span>
            <h2>{authMode === 'signin' ? 'Good to see you.' : authMode === 'signup' ? 'Make matchday yours.' : isRecoverySession ? 'Choose a new password.' : 'Reset your password.'}</h2>
            <p>{authMode === 'signin' ? 'Sign in to pick up where you left off.' : authMode === 'signup' ? 'Create an account to save predictions and track orders.' : isRecoverySession ? 'Set a new password for your Instant Bets account.' : 'We’ll email you a secure password reset link.'}</p>
            <form onSubmit={async (event) => { event.preventDefault(); await handleAuth(new FormData(event.currentTarget)) }}>
              {authMode === 'signup' && <label>Full name<input name="name" autoComplete="name" placeholder="Your name" required /></label>}
              {(authMode !== 'reset' || !isRecoverySession) && <label>Email address<input name="email" type="email" autoComplete="email" placeholder="you@example.com" required /></label>}
              {(authMode !== 'reset' || isRecoverySession) && <label>{authMode === 'reset' ? 'New password' : 'Password'}<input name="password" type="password" minLength={6} autoComplete={authMode === 'signin' ? 'current-password' : 'new-password'} placeholder="At least 6 characters" required /></label>}
              {error && <div className="form-error">{error}</div>}
              <button className="button button-green auth-submit" type="submit">{authMode === 'signin' ? 'Sign in' : authMode === 'signup' ? 'Create account' : isRecoverySession ? 'Save new password' : 'Send reset link'} <ArrowRight size={15} /></button>
            </form>
            {authMode === 'signin' && <button className="forgot-password" onClick={() => { setAuthMode('reset'); setError('') }}>Forgot password?</button>}
            <div className="auth-switch">{authMode === 'signup' ? 'Already have an account?' : 'New to Instant Bets?'} <button onClick={() => { setAuthMode(authMode === 'signup' || authMode === 'reset' ? 'signin' : 'signup'); setIsRecoverySession(false); setError('') }}>{authMode === 'signup' || authMode === 'reset' ? 'Sign in' : 'Create account'}</button></div>
            <div className="auth-note"><LockKeyhole size={12} /> Authentication is secured by Supabase.</div>
          </div>
        </div>
      )}

      {checkoutOrder && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setCheckoutOrder(null) }}><div className="order-modal"><button className="modal-close" aria-label="Close" onClick={() => setCheckoutOrder(null)}><X size={17} /></button><span className="success-icon"><Check size={21} /></span><span className="section-kicker">ORDER CREATED</span><h2>Your order is in.</h2><p className="order-modal-copy">Your selections are reserved while payment is verified manually.</p><div className="order-reference"><span>ORDER REFERENCE</span><strong>{checkoutOrder.id}</strong></div><div className="payment-instructions"><strong><CreditCard size={15} /> Complete payment via Telegram</strong><p>Contact the Instant Bets admin with your order reference. Your predictions unlock once payment is confirmed.</p></div><a className="button button-green telegram-button" href="https://t.me/instantbuilds_support" target="_blank" rel="noreferrer">Contact admin on Telegram <ArrowUpRight size={15} /></a><button className="order-modal-dashboard" onClick={() => { setCheckoutOrder(null); setPage('dashboard'); setDashboardTab('My Orders') }}>View order in my dashboard <ArrowRight size={14} /></button></div></div>}
      {toast && <div className="toast"><CheckCircle2 size={16} />{toast}</div>}
    </div>
  )
}

function StatCard({ icon, label, value, detail }: { icon: ReactNode; label: string; value: string; detail: string }) {
  return <article className="stat-card"><span className="stat-icon">{icon}</span><span className="stat-label">{label}</span><strong>{value}</strong><small>{detail}</small></article>
}

function OrderRow({ order, games, expanded = false, admin = false, customer, onStatusChange, onBookWithReference, isBooked = false }: { order: Order; games: Game[]; expanded?: boolean; admin?: boolean; customer?: UserProfile; onStatusChange?: (id: string, status: OrderStatus) => void; onBookWithReference?: (reference: string) => void; isBooked?: boolean }) {
  const matchNames = order.gameIds.map((id) => order.gameSnapshots?.find((game) => game.id === id) ?? games.find((game) => game.id === id)).filter((game): game is Game => Boolean(game)).map((game) => `${game.home} v ${game.away}`)
  const canBookWithReference = ['Paid', 'Processing', 'Completed'].includes(order.status) && onBookWithReference
  return <div className={`order-row ${expanded ? 'expanded' : ''}`}><div className="order-id-cell"><span className="order-id">#{order.id}</span><small>{shortDate(order.createdAt)}{customer ? ` · ${customer.name}` : ''}</small>{expanded && <span className="order-matches">{matchNames.join(' · ') || 'Archived match'}</span>}{canBookWithReference && (isBooked ? <span className="order-booked-note">Booking created for this reference</span> : <button className="order-book-action" onClick={() => onBookWithReference(order.id)}>Use reference to book <ArrowRight size={12} /></button>)}</div><strong className="order-amount">{money(order.total, order.currency ?? 'NGN')}</strong><span className={`status-pill status-${order.status.toLowerCase().replaceAll(' ', '-')}`}>{order.status}</span>{admin && onStatusChange ? <select className="status-select" value={order.status} onChange={(event) => onStatusChange(order.id, event.target.value as OrderStatus)} aria-label="Update order status">{['Pending Payment', 'Paid', 'Processing', 'Completed', 'Cancelled'].map((status) => <option key={status}>{status}</option>)}</select> : <span className="order-count">{order.gameIds.length} {order.gameIds.length === 1 ? 'pick' : 'picks'}</span>}</div>
}

function BookingRow({ booking, games, predictionScores, admin = false, customer, onStatusChange }: { booking: Booking; games: Game[]; predictionScores?: Record<string, string>; admin?: boolean; customer?: UserProfile; onStatusChange?: (id: string, status: string) => void }) {
  const matchNames = booking.gameIds.map((id) => booking.gameSnapshots?.find((game) => game.id === id) ?? games.find((game) => game.id === id)).filter((game): game is Game => Boolean(game)).map((game) => ({ ...game, score: predictionScores?.[game.id] ?? game.score }))
  return <div className="booking-row"><div className="booking-ref-icon"><Ticket size={16} /></div><div className="booking-main"><strong>{booking.id}</strong><small>{shortDate(booking.createdAt)}{customer ? ` · ${customer.name}` : ''}</small><div className="booking-matches">{matchNames.length ? matchNames.map((game) => <span key={game.id}>{game.home} <b>{game.score}</b> {game.away}</span>) : <span>Archived selections</span>}</div></div>{admin && onStatusChange ? <select className="status-select" value={booking.status} onChange={(event) => onStatusChange(booking.id, event.target.value)} aria-label="Update booking status"><option>Active</option><option>Settled</option><option>Cancelled</option></select> : <span className={`status-pill status-${statusClassName(booking.status)}`}>{booking.status}</span>}</div>
}

function statusClassName(status: string) {
  return status.toLowerCase().replaceAll(' · ', '-').replaceAll(' ', '-').replaceAll('·', '')
}

export default App
