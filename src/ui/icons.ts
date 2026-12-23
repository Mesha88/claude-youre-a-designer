import {
  ArrowLeft, ArrowRight, Bell, Bookmark, Calendar, Camera, ChartColumn, Check, ChevronDown, ChevronLeft, ChevronRight, ChevronUp,
  CircleQuestionMark, Clock, CreditCard, Download, Ellipsis, Eye, File, Folder, Funnel, Globe, Grid2x2, Heart, House, Image, Info,
  Link, List, Lock, LogOut, type LucideIcon, Mail, MapPin, Menu, MessageCircle, Minus, Pencil, Phone, Play, Plus, Search, Send,
  Settings, Share2, ShoppingCart, Star, Sun, Tag, Trash2, TriangleAlert, Upload, User, Users, X, Zap,
} from 'lucide-react'
import type { IconName } from '../core/tree.ts'

export const ICON: Record<IconName, LucideIcon> = {
  'arrow-left': ArrowLeft, 'arrow-right': ArrowRight, bell: Bell, bookmark: Bookmark, calendar: Calendar, camera: Camera,
  chart: ChartColumn, check: Check, 'chevron-down': ChevronDown, 'chevron-left': ChevronLeft, 'chevron-right': ChevronRight,
  'chevron-up': ChevronUp, clock: Clock, 'credit-card': CreditCard, download: Download, edit: Pencil, eye: Eye, file: File,
  filter: Funnel, folder: Folder, globe: Globe, grid: Grid2x2, heart: Heart, help: CircleQuestionMark, home: House, image: Image,
  info: Info, link: Link, list: List, lock: Lock, 'log-out': LogOut, mail: Mail, 'map-pin': MapPin, menu: Menu,
  message: MessageCircle, minus: Minus, more: Ellipsis, phone: Phone, play: Play, plus: Plus, search: Search, send: Send,
  settings: Settings, share: Share2, 'shopping-cart': ShoppingCart, star: Star, sun: Sun, tag: Tag, trash: Trash2, upload: Upload,
  user: User, users: Users, warning: TriangleAlert, x: X, zap: Zap,
}
