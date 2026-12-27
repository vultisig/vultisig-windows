import {
  Account,
  getAccount,
  getMint,
  TOKEN_2022_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  TokenAccountNotFoundError,
  TokenInstruction,
} from '@solana/spl-token'
import { PublicKey } from '@solana/web3.js'
import { TW } from '@trustwallet/wallet-core'
import { Chain } from '@vultisig/core-chain/Chain'
import { Coin, CoinKey } from '@vultisig/core-chain/coin/Coin'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { parseProgramCall } from './index'

vi.mock('@solana/spl-token', async importOriginal => ({
  ...(await importOriginal<typeof import('@solana/spl-token')>()),
  getAccount: vi.fn(),
  getMint: vi.fn(),
}))

const publicKeyFromSeed = (seed: number) =>
  new PublicKey(new Uint8Array(32).fill(seed))

const senderTokenAccount = publicKeyFromSeed(1)
const recipientTokenAccount = publicKeyFromSeed(2)
const vaultWallet = publicKeyFromSeed(3)
const mint = publicKeyFromSeed(4)
const recipientWallet = publicKeyFromSeed(5)

const keys = [
  senderTokenAccount,
  recipientTokenAccount,
  vaultWallet,
  mint,
  TOKEN_PROGRAM_ID,
  TOKEN_2022_PROGRAM_ID,
]

type TokenAccountInput = {
  address: PublicKey
  owner: PublicKey
}

const tokenAccount = ({ address, owner }: TokenAccountInput): Account => ({
  address,
  mint,
  owner,
  amount: 1000n,
  delegate: null,
  delegatedAmount: 0n,
  isInitialized: true,
  isFrozen: false,
  isNative: false,
  rentExemptReserve: null,
  closeAuthority: null,
  tlvData: Buffer.alloc(0),
})

const tokenAccounts = [
  tokenAccount({ address: senderTokenAccount, owner: vaultWallet }),
  tokenAccount({ address: recipientTokenAccount, owner: recipientWallet }),
]

const getCoin = async ({ id }: CoinKey): Promise<Coin> => ({
  chain: Chain.Solana,
  id,
  decimals: 6,
  ticker: 'PYUSD',
})

const parseSingleInstruction = (
  instruction: TW.Solana.Proto.RawMessage.IInstruction
) =>
  parseProgramCall({
    tx: {
      accountKeys: keys.map(key => key.toBase58()),
      instructions: [instruction],
    },
    keys,
    senderAddress: vaultWallet.toBase58(),
    getCoin,
    swapProvider: '',
    data: 'raw-transaction',
    isOnlyReview: true,
  })

const token2022ProgramIndex = keys.indexOf(TOKEN_2022_PROGRAM_ID)

describe('parseProgramCall', () => {
  beforeEach(() => {
    vi.mocked(getAccount).mockReset()
    vi.mocked(getAccount).mockImplementation(async (_connection, address) => {
      const account = tokenAccounts.find(candidate =>
        candidate.address.equals(address)
      )
      if (!account) throw new TokenAccountNotFoundError()
      return account
    })
    vi.mocked(getMint).mockResolvedValue({
      address: mint,
      mintAuthority: null,
      supply: 1000n,
      decimals: 6,
      isInitialized: true,
      freezeAuthority: null,
      tlvData: Buffer.alloc(0),
    })
  })

  it('decodes a Token-2022 TransferChecked as a transfer to the recipient wallet', async () => {
    const data = new Uint8Array(10)
    data[0] = TokenInstruction.TransferChecked
    new DataView(data.buffer).setBigUint64(1, 100n, true)
    data[9] = 6

    const result = await parseSingleInstruction({
      programId: token2022ProgramIndex,
      accounts: [0, 3, 1, 2],
      programData: data,
    })

    expect(result).toMatchObject({
      transfer: {
        inAmount: '100',
        receiverAddress: recipientWallet.toBase58(),
      },
    })
  })

  it('refuses a Token-2022 extension instruction instead of reading it as a transfer', async () => {
    await expect(
      parseSingleInstruction({
        programId: token2022ProgramIndex,
        accounts: [0, 3, 1, 2],
        programData: Uint8Array.from([
          TokenInstruction.TransferFeeExtension,
          1,
        ]),
      })
    ).rejects.toThrow('Unsupported token instruction: TransferFeeExtension')
    expect(getAccount).not.toHaveBeenCalled()
  })
})
