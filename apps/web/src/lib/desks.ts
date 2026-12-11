export type {
  CollateralOption,
  DeskQuote,
  DeskSnapshot,
  MakerSetupAllowances,
  MakerWizardDraft,
  MidnightMarket,
  NotePositionState,
  RiskConfig,
  SharedMakerExposure,
  TokenMeta,
} from '../features/desks/types'

export {
  deleteWizardDraft,
  getKnownDeskAddresses,
  getKnownMarketIds,
  getKnownNoteAddresses,
  getWizardDrafts,
  registerKnownDeskAddress,
  registerKnownMarketId,
  registerKnownNoteAddress,
  saveWizardDraft,
} from '../features/desks/storage'

export {
  discoverAllDesks,
  loadDeskSnapshot,
  loadMidnightMarket,
  loadNoteRedemptionState,
  readTokenMeta,
} from '../features/desks/reads'

export {
  aggregateMakerExposure,
  buildAquaShipCalldata,
  executionApr,
  quoteDeskSwap,
  validateDeskTrade,
} from '../features/desks/quoting'
