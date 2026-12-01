// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/**
 * @dev Mock tUSD8 for local Anvil testing only. Never deploy to Aevum testnet.
 * Same decimals (6) as the real tUSD8.
 */
contract MockTUSD8 is ERC20 {
    constructor() ERC20("Mock tUSD8", "tUSD8") {}

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }
}
