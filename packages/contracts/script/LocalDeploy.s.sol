// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script, console2} from "forge-std/Script.sol";
import {AgentPaymentVault} from "../src/AgentPaymentVault.sol";
import {MockTUSD8} from "../src/mocks/MockTUSD8.sol";

/**
 * Local deployment for Anvil (chain id 44005 mirror).
 * Deploys MockTUSD8 + AgentPaymentVault and funds demo actors.
 *
 * Usage:
 *   anvil --chain-id 44005
 *   forge script script/LocalDeploy.s.sol --rpc-url http://127.0.0.1:8545 --broadcast
 */
contract LocalDeployScript is Script {
    // Fixed test identities (deterministic so tooling can rely on them)
    address constant OWNER = address(0x8aeCE4510bB4963e8B8b6Ff9052f369799C21116);
    address constant AGENT = address(0xd9E70f1Bd30a483eF4214422c5502B9deEa967e5);
    address constant SUPPLIER = address(0x05C125EB0ba6e62F53169682ff717f89e4050F4C);

    function run() external {
        uint256 deployerKey = vm.envOr("ANVIL_KEY0", uint256(0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80));
        vm.startBroadcast(deployerKey);

        MockTUSD8 token = new MockTUSD8();
        AgentPaymentVault vault = new AgentPaymentVault();

        // Fund demo actors: owner gets 10000 tUSD8, agent gets gas via anvil default
        token.mint(OWNER, 10_000 * 10 ** 6);

        vm.stopBroadcast();

        console2.log("MOCK_TUSD8_ADDRESS=%s", address(token));
        console2.log("VAULT_ADDRESS=%s", address(vault));
        console2.log("OWNER=%s", OWNER);
        console2.log("AGENT=%s", AGENT);
        console2.log("SUPPLIER=%s", SUPPLIER);
    }
}
